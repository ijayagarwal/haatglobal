"use server";

/**
 * Auth Server Actions.
 *
 * Baseline brute-force protection comes from Supabase Auth's own rate limits
 * on signUp/signInWithPassword/OTP. An app-level limiter (Redis-backed) lands
 * in P4.C082; until then we rely on Supabase + the middleware guard.
 *
 * Profile rows (public.users) are written via Drizzle (server-side, trusted)
 * so they exist regardless of email-confirmation state.
 */

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db/client";
import { buyerBusinessProfiles, users } from "@/lib/db/schema";
import { sendWelcomeBuyerEmail } from "@/lib/email/senders";
import { env } from "@/lib/env";
import { track } from "@/lib/observability/analytics";
import { resolveClientIp } from "@/lib/security/client-ip";
import { AUTH_RATE_LIMIT, checkRateLimit } from "@/lib/security/rate-limit";
import { safeInternalPath } from "@/lib/security/safe-path";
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

/**
 * Per-IP rate-limit guard for auth endpoints (Build Spec §16.1).
 * 5 attempts / 5 min; on exceed returns a brand-voice 429-style
 * AuthActionState. Caller fans this into the normal `_prev` slot.
 */
async function guardAuthRateLimit(namespace: string): Promise<AuthActionState | null> {
  const hdr = await headers();
  const ip = resolveClientIp(hdr);
  const verdict = checkRateLimit({
    namespace,
    key: ip,
    limit: AUTH_RATE_LIMIT.limit,
    windowSeconds: AUTH_RATE_LIMIT.windowSeconds,
  });
  if (verdict.ok) return null;
  return {
    ok: false,
    message: `Hold for ${verdict.retryAfterSeconds} seconds — too many attempts from this address.`,
  };
}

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
  if (isAlreadyRegisteredSignup(error, data.user)) {
    return {
      ok: false,
      alreadyRegistered: true,
      message: "An account with this email already exists — just sign in.",
    };
  }
  if (error) {
    return { ok: false, message: error.message };
  }
  if (!data.user) {
    return { ok: false, message: "Could not create your account. Try again." };
  }

  await ensureProfile(data.user, { type: "buyer", name });

  // Persist the buyer sub-type (they chose it on the form, so stamp
  // buyerKindChosenAt to suppress the in-app prompt) + an optional business
  // profile. Best-effort: a detail hiccup must never fail the signup.
  try {
    await db
      .update(users)
      .set({ buyerKind, buyerKindChosenAt: new Date() })
      .where(eq(users.id, data.user.id));
    if (buyerKind === "business") {
      const { businessName, headquartersCountry, registrationNumber, website, businessEmail } =
        parsed.data;
      if (businessName || headquartersCountry || registrationNumber || website || businessEmail) {
        await db
          .insert(buyerBusinessProfiles)
          .values({
            userId: data.user.id,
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
    distinctId: data.user.id,
    properties: { surface: "buyer", method: "email_password" },
  });
  // Welcome email (never throws). Moves to a background queue in P4.C029.
  await sendWelcomeBuyerEmail(email, name);

  // Email confirmation OFF → session present → straight in.
  if (data.session) {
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

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    // Don't leak whether the email exists — generic message.
    return { ok: false, message: "Email or password is incorrect." };
  }
  if (data.user) {
    await ensureProfile(data.user);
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
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}
