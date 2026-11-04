"use server";

/**
 * Auth Server Actions.
 *
 * AUTH_PROVIDER picks the backend (ADR-014): "supabase" calls Supabase Auth
 * exactly as before; "haat" calls Better Auth through lib/auth/haat.ts. The
 * form-facing contract — validation, copy, redirects, profile writes — is
 * shared, so the switch is invisible to the forms.
 *
 * Brute-force protection: the per-IP guard below (lib/auth/rate-guard.ts).
 * In Supabase mode Supabase Auth's own rate limits sit behind it; in haat
 * mode the guard also keeps a database counter, password attempts and
 * sign-in links are also capped per email address (lib/auth/limits.ts), and
 * Better Auth limits its own HTTP endpoints from the same table.
 *
 * Profile rows (public.users) are written via Drizzle (server-side, trusted)
 * so they exist regardless of email-confirmation state.
 */

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/lib/db/client";
import { buyerBusinessProfiles, users } from "@/lib/db/schema";
import { sendWelcomeBuyerEmail } from "@/lib/email/senders";
import { env } from "@/lib/env";
import { track } from "@/lib/observability/analytics";
import { safeInternalPath } from "@/lib/security/safe-path";
import { type AuthUser, authUserFromSupabase } from "./auth-user";
import {
  haatGoogleSignInUrl,
  haatSendMagicLink,
  haatSignInWithPassword,
  haatSignOut,
  haatSignUp,
} from "./haat";
import { AUTH_EMAIL_RATE_LIMITS } from "./limits";
import { guardAuthEmailRateLimit, guardAuthRateLimit } from "./rate-guard";
import { type AuthActionState, buyerSignupSchema, loginSchema, magicLinkSchema } from "./schemas";
import { ensureProfile } from "./session";
import { createSupabaseServerClient } from "./supabase-server";

function zodToFieldErrors(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}

/**
 * Did this signUp attempt hit an already-registered email? Supabase reports it
 * differently by "confirm email" setting:
 *   • confirm OFF → an explicit `user_already_exists` error.
 *   • confirm ON  → anti-enumeration placeholder: no error, a user with an
 *                   empty `identities` array (the real row is untouched).
 * Both mean the same thing to the buyer — an account already exists.
 */
function isAlreadyRegisteredSignup(
  error: { code?: string; message?: string } | null,
  user: { identities?: unknown[] | null } | null | undefined,
): boolean {
  if (error) {
    return (
      error.code === "user_already_exists" ||
      /already\s+(registered|exists)/i.test(error.message ?? "")
    );
  }
  return !!user && Array.isArray(user.identities) && user.identities.length === 0;
}

const ALREADY_REGISTERED: AuthActionState = {
  ok: false,
  alreadyRegistered: true,
  message: "An account with this email already exists — just sign in.",
};

const callbackUrl = `${env.NEXT_PUBLIC_APP_URL}/auth/callback`;

// ---------------------------------------------------------------------------
// Buyer signup (email + password)
// ---------------------------------------------------------------------------

export async function signUpBuyer(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const limited = await guardAuthRateLimit("auth:signup");
  if (limited) return limited;

  const parsed = buyerSignupSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    marketingOptIn: formData.get("marketingOptIn") === "on",
    buyerKind: formData.get("buyerKind") ?? "individual",
    businessName: formData.get("businessName") ?? undefined,
    headquartersCountry: formData.get("headquartersCountry") ?? undefined,
    registrationNumber: formData.get("registrationNumber") ?? undefined,
    website: formData.get("website") ?? undefined,
    businessEmail: formData.get("businessEmail") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, fieldErrors: zodToFieldErrors(parsed.error) };
  }

  const { name, email, password, buyerKind } = parsed.data;

  // The new auth user, and whether it already holds a session (it never does
  // while "confirm email" is on — then the buyer confirms first).
  let account: { user: AuthUser; signedIn: boolean };

  if (env.AUTH_PROVIDER === "haat") {
    const result = await haatSignUp({ email, password, name });
    if (result.kind === "exists") return ALREADY_REGISTERED;
    if (result.kind === "error") return { ok: false, message: result.message };
    account = { user: result.user, signedIn: false };
  } else {
    const supabase = await createSupabaseServerClient();

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name }, emailRedirectTo: callbackUrl },
    });

    // Existing-email signup → steer the buyer to sign in. Supabase surfaces this
    // two ways depending on the "confirm email" setting, so catch both before we
    // try to write a profile row (which would collide on the unique email and
    // throw to the generic error boundary).
    if (isAlreadyRegisteredSignup(error, data.user)) return ALREADY_REGISTERED;
    if (error) {
      return { ok: false, message: error.message };
    }
    if (!data.user) {
      return { ok: false, message: "Could not create your account. Try again." };
    }
    account = { user: authUserFromSupabase(data.user), signedIn: !!data.session };
  }

  await ensureProfile(account.user, { type: "buyer", name });

  // Persist the buyer sub-type (they chose it on the form, so stamp
  // buyerKindChosenAt to suppress the in-app prompt) + an optional business
  // profile. Best-effort: a detail hiccup must never fail the signup.
  try {
    await db
      .update(users)
      .set({ buyerKind, buyerKindChosenAt: new Date() })
      .where(eq(users.id, account.user.id));
    if (buyerKind === "business") {
      const { businessName, headquartersCountry, registrationNumber, website, businessEmail } =
        parsed.data;
      if (businessName || headquartersCountry || registrationNumber || website || businessEmail) {
        await db
          .insert(buyerBusinessProfiles)
          .values({
            userId: account.user.id,
            businessName: businessName ?? null,
            headquartersCountry: headquartersCountry ?? null,
            registrationNumber: registrationNumber ?? null,
            website: website ?? null,
            businessEmail: businessEmail ?? null,
          })
          .onConflictDoNothing({ target: buyerBusinessProfiles.userId });
      }
    }
  } catch {
    // Non-fatal — the buyer account exists; details can be added later.
  }
  track({
    event: "signup_completed",
    distinctId: account.user.id,
    properties: { surface: "buyer", method: "email_password" },
  });
  // Welcome email (never throws). Moves to a background queue in P4.C029.
  await sendWelcomeBuyerEmail(email, name);

  // Email confirmation OFF → session present → straight in.
  if (account.signedIn) {
    redirect("/");
  }

  // Confirmation ON → no session yet.
  return {
    ok: true,
    message: "Check your email to confirm your account, then sign in.",
  };
}

// ---------------------------------------------------------------------------
// Login (email + password)
// ---------------------------------------------------------------------------

export async function loginWithPassword(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const limited = await guardAuthRateLimit("auth:login");
  if (limited) return limited;

  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { ok: false, fieldErrors: zodToFieldErrors(parsed.error) };
  }

  if (env.AUTH_PROVIDER === "haat") {
    const perAccount = await guardAuthEmailRateLimit(
      "auth:login",
      parsed.data.email,
      AUTH_EMAIL_RATE_LIMITS.login,
    );
    if (perAccount) return perAccount;
    const next = safeInternalPath(formData.get("next") as string | null);
    const result = await haatSignInWithPassword(parsed.data.email, parsed.data.password, next);
    // Only reported after the password matched, so it reveals nothing to a
    // guesser; a fresh confirmation link has been sent.
    if (result.kind === "unconfirmed") {
      return {
        ok: false,
        message: "Confirm your email to sign in — we've sent you a fresh link.",
      };
    }
    // Don't leak whether the email exists — generic message.
    if (result.kind === "invalid") return { ok: false, message: "Email or password is incorrect." };
    await ensureProfile(result.user);
    redirect(next);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    // Don't leak whether the email exists — generic message.
    return { ok: false, message: "Email or password is incorrect." };
  }
  if (data.user) {
    await ensureProfile(authUserFromSupabase(data.user));
  }

  redirect(safeInternalPath(formData.get("next") as string | null));
}

// ---------------------------------------------------------------------------
// Magic link (passwordless)
// ---------------------------------------------------------------------------

export async function loginWithMagicLink(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const limited = await guardAuthRateLimit("auth:magic_link");
  if (limited) return limited;

  const parsed = magicLinkSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { ok: false, fieldErrors: zodToFieldErrors(parsed.error) };
  }

  if (env.AUTH_PROVIDER === "haat") {
    const perAddress = await guardAuthEmailRateLimit(
      "auth:magic_link",
      parsed.data.email,
      AUTH_EMAIL_RATE_LIMITS.magicLink,
    );
    if (perAddress) return perAddress;
    const sent = await haatSendMagicLink(parsed.data.email);
    if (!sent.ok) return { ok: false, message: sent.message };
    return { ok: true, message: "Check your email for a sign-in link." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: { emailRedirectTo: callbackUrl },
  });

  if (error) {
    return { ok: false, message: error.message };
  }
  return { ok: true, message: "Check your email for a sign-in link." };
}

// ---------------------------------------------------------------------------
// Google OAuth (returns the provider URL to redirect to)
// ---------------------------------------------------------------------------

export async function signInWithGoogle(next = "/"): Promise<AuthActionState> {
  if (env.AUTH_PROVIDER === "haat") {
    const url = await haatGoogleSignInUrl(next);
    if (!url) return { ok: false, message: "Could not start Google sign-in." };
    redirect(url);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${callbackUrl}?next=${encodeURIComponent(next)}`,
    },
  });
  if (error || !data.url) {
    return { ok: false, message: "Could not start Google sign-in." };
  }
  redirect(data.url);
}

// ---------------------------------------------------------------------------
// Sign out
// ---------------------------------------------------------------------------

export async function signOut(): Promise<void> {
  if (env.AUTH_PROVIDER === "haat") {
    await haatSignOut();
    redirect("/");
  }

  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}
