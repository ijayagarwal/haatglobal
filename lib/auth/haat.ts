import "server-only";

/**
 * The AUTH_PROVIDER=haat side of every auth flow — thin wrappers over the
 * Better Auth server API (lib/auth/better-auth.ts) that speak AuthUser and
 * plain results, so lib/auth/actions.ts and friends can branch on the
 * provider in one line. Called only in haat mode.
 *
 * Every call passes the incoming request headers: Better Auth reads the
 * session cookie from them, and the nextCookies plugin writes any cookie it
 * sets back through next/headers (Server Actions and Route Handlers only;
 * Server Components are read-only and skip the session refresh).
 */

import { isAPIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/lib/db/client";
import { authUsers } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { type AuthUser, authUserFromBetterAuth } from "./auth-user";
import { getAuth } from "./better-auth";
import { completionUrl } from "./completion";

/** The signed-in user, or null. */
export async function haatSessionUser(): Promise<AuthUser | null> {
  try {
    const session = await getAuth().api.getSession({ headers: await headers() });
    return session ? authUserFromBetterAuth(session.user) : null;
  } catch (err) {
    // A malformed or revoked cookie reads as "signed out", like Supabase's
    // getUser(). Anything else (database down, schema drift) is loud.
    if (isAPIError(err)) return null;
    throw err;
  }
}

export type HaatSignUpResult =
  | { kind: "created"; user: AuthUser }
  | { kind: "exists" }
  | { kind: "error"; message: string };

/**
 * Email + password sign-up. Creates the user and its credential account and
 * sends the confirmation email (whose link lands on /auth/complete?next=…).
 * No session until the email is confirmed.
 *
 * An email that already has an account comes back from Better Auth as a
 * synthetic user that was never written (enumeration protection) — the same
 * shape Supabase gave with "confirm email" on. A lookup of the returned id
 * tells the two apart.
 */
export async function haatSignUp(input: {
  email: string;
  password: string;
  name?: string;
  intent?: "seller";
  next?: string;
}): Promise<HaatSignUpResult> {
  let created: { user: { id: string; email: string; name?: string | null } };
  try {
    created = await getAuth().api.signUpEmail({
      body: {
        email: input.email,
        password: input.password,
        name: input.name ?? "",
        callbackURL: completionUrl(env.NEXT_PUBLIC_APP_URL, input.next),
      },
      headers: await headers(),
    });
  } catch (err) {
    if (!isAPIError(err)) throw err;
    if (String(err.body?.code ?? "").startsWith("USER_ALREADY_EXISTS")) return { kind: "exists" };
    return {
      kind: "error",
      message: err.body?.message || "Could not create your account. Try again.",
    };
  }

  const [row] = await db
    .select({ id: authUsers.id })
    .from(authUsers)
    .where(eq(authUsers.id, created.user.id))
    .limit(1);
  if (!row) return { kind: "exists" };

  if (input.intent) {
    // Server-side only (the field is input:false for Better Auth). Lands
    // before anyone can click the confirmation link.
    await db.update(authUsers).set({ intent: input.intent }).where(eq(authUsers.id, row.id));
  }
  return {
    kind: "created",
    user: authUserFromBetterAuth({ ...created.user, intent: input.intent }),
  };
}

export type HaatSignInResult =
  | { kind: "signed-in"; user: AuthUser }
  /** Right password, email never confirmed: a fresh confirmation link was sent. */
  | { kind: "unconfirmed" }
  | { kind: "invalid" };

/**
 * Email + password sign-in. Sets the session cookie on success. Unknown
 * email and wrong password are both "invalid", so the caller can show one
 * generic message.
 *
 * Better Auth checks the password before the confirmation state, so
 * "unconfirmed" is only ever reported to someone who knew the password —
 * it leaks nothing. With emailVerification.sendOnSignIn it has also mailed
 * a fresh confirmation link (landing on /auth/complete?next=…): the only
 * resend path an unconfirmed account has, and unlike a magic link it keeps
 * the account's password and Google link.
 */
export async function haatSignInWithPassword(
  email: string,
  password: string,
  next?: string,
): Promise<HaatSignInResult> {
  try {
    const result = await getAuth().api.signInEmail({
      body: { email, password, callbackURL: completionUrl(env.NEXT_PUBLIC_APP_URL, next) },
      headers: await headers(),
    });
    return { kind: "signed-in", user: authUserFromBetterAuth(result.user) };
  } catch (err) {
    if (!isAPIError(err)) throw err;
    if (err.body?.code === "EMAIL_NOT_VERIFIED") return { kind: "unconfirmed" };
    return { kind: "invalid" };
  }
}

/** Email a one-time sign-in link (lands on /auth/complete). */
export async function haatSendMagicLink(
  email: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    await getAuth().api.signInMagicLink({
      body: { email, callbackURL: completionUrl(env.NEXT_PUBLIC_APP_URL) },
      headers: await headers(),
    });
    return { ok: true };
  } catch (err) {
    if (!isAPIError(err)) throw err;
    return {
      ok: false,
      message: err.body?.message || "Could not send the sign-in link. Try again.",
    };
  }
}

/**
 * Google's consent-screen URL. The OAuth state cookie is set on the way out;
 * Google returns to /api/auth/callback/google, then /auth/complete?next=….
 * Failures come back to the same completion URL with ?error=.
 */
export async function haatGoogleSignInUrl(next: string): Promise<string | null> {
  const callbackURL = completionUrl(env.NEXT_PUBLIC_APP_URL, next);
  try {
    const result = await getAuth().api.signInSocial({
      body: {
        provider: "google",
        callbackURL,
        errorCallbackURL: callbackURL,
        disableRedirect: true,
      },
      headers: await headers(),
    });
    return result.url ?? null;
  } catch (err) {
    if (isAPIError(err)) return null;
    throw err;
  }
}

/** End this browser's session (database row + cookies). */
export async function haatSignOut(): Promise<void> {
  try {
    await getAuth().api.signOut({ headers: await headers() });
  } catch (err) {
    // Already signed out is fine — the caller redirects home either way.
    if (!isAPIError(err)) throw err;
  }
}

/**
 * Revoke every session this user has, on every device, then clear this
 * browser's cookies. Other devices drop out on their next request once the
 * ≤5-minute session cookie cache lapses.
 *
 * Better Auth re-reads this browser's session from the database first
 * (sensitive route). If it is gone — the cookie cache still vouched for it —
 * nothing was revoked: this returns false, so the caller sends the user to
 * sign in again rather than claiming success. Any other failure throws.
 */
export async function haatSignOutEverywhere(): Promise<boolean> {
  const hdrs = await headers();
  let revoked = true;
  try {
    await getAuth().api.revokeSessions({ headers: hdrs });
  } catch (err) {
    if (!isAPIError(err) || err.statusCode !== 401) throw err;
    revoked = false;
  }
  await haatSignOut();
  return revoked;
}

/**
 * Set the signed-in user's password without asking for the old one (the
 * /account/security UX). Replaces the credential password, or creates the
 * credential account for a Google- or magic-link-only user.
 *
 * The session is read from the database, not the ≤5-minute cookie cache: a
 * session already revoked (sign out everywhere) must not be able to pick a
 * new password. Returns false, changing nothing, when that session is gone
 * or belongs to someone else.
 *
 * Like Supabase's updateUser({ password }), every other session of the user
 * is revoked — before the write, so a failure keeps the old password rather
 * than a new one with stolen sessions still alive. This browser stays signed
 * in.
 */
export async function haatSetPassword(userId: string, password: string): Promise<boolean> {
  const auth = getAuth();
  let current: Awaited<ReturnType<typeof auth.api.getSession>>;
  try {
    current = await auth.api.getSession({
      headers: await headers(),
      query: { disableCookieCache: true },
    });
  } catch (err) {
    if (isAPIError(err)) return false;
    throw err;
  }
  if (!current || current.user.id !== userId) return false;

  const ctx = await auth.$context;
  const sessions = await ctx.internalAdapter.listSessions(userId);
  await Promise.all(
    sessions
      .filter((s) => s.token !== current.session.token)
      .map((s) => ctx.internalAdapter.deleteSession(s.token)),
  );

  const hash = await ctx.password.hash(password);
  const accounts = await ctx.internalAdapter.findAccounts(userId);
  const hasCredential = accounts.some(
    (a) => a.providerId === "credential" && String(a.accountId) === userId,
  );
  if (hasCredential) {
    await ctx.internalAdapter.updatePassword(userId, hash);
  } else {
    await ctx.internalAdapter.linkAccount({
      userId,
      providerId: "credential",
      accountId: userId,
      password: hash,
    });
  }
  return true;
}
