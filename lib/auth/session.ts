import "server-only";

/**
 * Session + RBAC helpers for server code.
 *
 * getUser()      → the signed-in AuthUser or null, from whichever provider
 *                  AUTH_PROVIDER selects (Supabase: revalidated via
 *                  getUser, not getSession — see Supabase SSR guidance;
 *                  haat: Better Auth's session, ADR-014).
 * getProfile()   → the public.users row (our app profile) or null.
 * requireUser()  → profile or redirect to /login?next=…
 * requireRole()  → profile or redirect (to login if anon, / if wrong role).
 * ensureProfile()→ idempotent upsert of the public.users row from an auth
 *                  user; the safety net so a profile always exists post-auth.
 */

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/lib/db/client";
import { type User, users } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { attachReferralFromCookie } from "@/lib/offers/referral-actions";
import { type AuthUser, authUserFromSupabase } from "./auth-user";
import { haatSessionUser } from "./haat";
import { createSupabaseServerClient } from "./supabase-server";

export type { AuthUser } from "./auth-user";
export type UserType = User["type"];

/** The authenticated user, or null. Revalidates the token / session. */
export async function getUser(): Promise<AuthUser | null> {
  if (env.AUTH_PROVIDER === "haat") return haatSessionUser();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? authUserFromSupabase(user) : null;
}

/** The app profile row for the current user, or null if not authed. */
export async function getProfile(): Promise<User | null> {
  const authUser = await getUser();
  if (!authUser) return null;
  const rows = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
  if (rows[0] || env.AUTH_PROVIDER !== "haat") return rows[0] ?? null;
  // haat only: Better Auth sets the session cookie before redirecting to
  // /auth/complete, so a session can exist whose completion step never ran
  // (closed tab, failed request). Without a profile every requireUser()
  // bounces to /login, which bounces a signed-in user straight back — so
  // finish the job here. Idempotent; the welcome email stays with
  // /auth/complete.
  await ensureProfile(authUser, authUser.intent === "seller" ? { type: "seller" } : undefined);
  const retry = await db.select().from(users).where(eq(users.id, authUser.id)).limit(1);
  return retry[0] ?? null;
}

/** Require an authenticated profile; redirect to login (with return path) if not. */
export async function requireUser(nextPath = "/"): Promise<User> {
  const profile = await getProfile();
  if (!profile) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  return profile;
}

/**
 * Require a specific user type. Redirects anonymous users to login; redirects
 * authenticated-but-wrong-type users to the home page (no privilege leak).
 */
export async function requireRole(role: UserType | UserType[], nextPath = "/"): Promise<User> {
  const profile = await getProfile();
  if (!profile) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  const allowed = Array.isArray(role) ? role : [role];
  if (!allowed.includes(profile.type)) {
    redirect("/");
  }
  return profile;
}

/**
 * Require a seller. Anonymous → login; a non-seller (e.g. a buyer) → the seller
 * signup flow (so they can become one) rather than bounced home. Returns the
 * seller profile.
 */
export async function requireSeller(nextPath = "/seller"): Promise<User> {
  const profile = await getProfile();
  if (!profile) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  if (profile.type !== "seller") {
    redirect("/seller/signup");
  }
  return profile;
}

/**
 * Require a field rep. Anonymous → login; any other role → home (no privilege
 * leak by way of an informative redirect). Reps onboard sellers on their
 * behalf — see app/field-rep + lib/field-rep.
 */
export async function requireFieldRep(nextPath = "/field-rep"): Promise<User> {
  const profile = await getProfile();
  if (!profile) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  if (profile.type !== "field_rep") {
    redirect("/");
  }
  return profile;
}

/**
 * Require an admin. Anonymous → login; any other role → home (no privilege
 * leak by way of an informative redirect). Admin operates the review queue
 * + ops surfaces under /admin.
 */
export async function requireAdmin(nextPath = "/admin"): Promise<User> {
  const profile = await getProfile();
  if (!profile) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  if (profile.type !== "admin") {
    redirect("/");
  }
  return profile;
}

/**
 * Require a B2B buyer. Anonymous → login; non-b2b types → /business/register
 * so they can upgrade their account. Used by /b2b/* and /business/onboarding.
 */
export async function requireB2BBuyer(nextPath = "/b2b"): Promise<User> {
  const profile = await getProfile();
  if (!profile) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  if (profile.type !== "b2b_buyer") {
    redirect("/business/register");
  }
  return profile;
}

/**
 * Idempotently ensure a public.users row exists for an auth user. Called after
 * signup and on the auth callback so the profile always exists even if a prior
 * step failed. Does not downgrade an existing type.
 *
 * Returns `{ created }` — true only when THIS call inserted the row (a
 * brand-new account), so callers (e.g. the OAuth callback) can send a
 * welcome email exactly once, not on every subsequent login.
 */
export async function ensureProfile(
  authUser: AuthUser,
  defaults?: { type?: UserType; name?: string; phone?: string },
): Promise<{ created: boolean }> {
  const metaName = authUser.name;

  const inserted = await db
    .insert(users)
    .values({
      id: authUser.id,
      type: defaults?.type ?? "buyer",
      email: authUser.email ?? null,
      name: defaults?.name ?? metaName ?? null,
      phone: defaults?.phone ?? null,
    })
    // No target: skip on ANY unique conflict, not just the id PK. A row can
    // already exist under this email with a different id (e.g. a re-signup that
    // Supabase obfuscated with a fresh auth uid), and colliding on the unique
    // email must never throw here — it would surface the generic error boundary
    // to an otherwise-fine flow. "Do nothing" is the right call: `created`
    // reports false and callers skip the one-time welcome email.
    .onConflictDoNothing()
    .returning({ id: users.id });

  const created = inserted.length > 0;

  // Bind any invite the browser is carrying. This lives here because
  // ensureProfile is the single choke point every signup path goes through —
  // buyer signup, seller signup, and the OAuth callback all land on it. Wiring
  // it per-call-site is how it got missed entirely the first time.
  if (created) {
    await attachReferralFromCookie(authUser.id);
  }

  return { created };
}
