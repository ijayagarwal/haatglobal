import "server-only";

/**
 * Better Auth — haat's in-app auth when AUTH_PROVIDER=haat (ADR-014).
 *
 * Tables: auth_users / auth_sessions / auth_accounts / auth_verifications /
 * auth_rate_limits in our own Postgres (lib/db/schema/auth.ts), reached
 * through Drizzle. auth_users.id == public.users.id; ids are uuids minted
 * by Postgres (generateId "uuid" — it is also the only strategy that gives
 * Better Auth's single-use reservation rows a uuid-shaped key).
 *
 * The browser only ever talks to Better Auth for the link and redirect legs
 * (/api/auth/verify-email, /magic-link/verify, /callback/google). Starting a
 * sign-up or sign-in goes through our Server Actions (lib/auth/actions.ts),
 * which add the rate-limit guard, the generic error copy and ensureProfile —
 * so those endpoints are switched off over HTTP (`disabledPaths` only blocks
 * the router; auth.api calls from the server still work).
 *
 * The instance is built lazily: in Supabase mode nothing here runs, and no
 * Better Auth secret is needed.
 */

import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  authAccounts,
  authRateLimits,
  authSessions,
  authUsers,
  authVerifications,
} from "@/lib/db/schema";
import { sendConfirmEmail, sendMagicLinkEmail } from "@/lib/email/auth-senders";
import { env } from "@/lib/env";
import { COMPLETE_PATH, trustedOriginsFor } from "./completion";
import { LONGEST_AUTH_WINDOW_SECONDS, MAX_PASSWORD_LENGTH } from "./limits";
import { createPasswordVerifier, hashPassword, type LegacyMatch } from "./password";

/** Better Auth model name → Drizzle table. Keys are the modelNames below. */
export const AUTH_TABLES = {
  auth_users: authUsers,
  auth_sessions: authSessions,
  auth_accounts: authAccounts,
  auth_verifications: authVerifications,
  auth_rate_limits: authRateLimits,
} as const;

const DAY = 60 * 60 * 24;

/** Sessions last 30 days and roll forward daily while in use. */
export const SESSION_EXPIRES_IN = 30 * DAY;
/**
 * The signed session cache in a cookie saves a DB read per request. Kept at
 * 5 minutes so a revoked session (sign-out-everywhere, password change)
 * stops working within 5 minutes everywhere. Sensitive actions (setting a
 * password, sign out everywhere) skip the cache and read the database.
 */
export const SESSION_COOKIE_CACHE_MAX_AGE = 5 * 60;

/** Paths only our Server Actions may drive — 404 over HTTP. */
export const HTTP_DISABLED_PATHS = [
  "/sign-up/email",
  "/sign-in/email",
  "/sign-in/magic-link",
  "/sign-in/social",
  // No reset-by-token flow: "forgot password" is the magic link, and the
  // new password is set from /account/security.
  "/request-password-reset",
  "/reset-password",
  // Name / email live in public.users; account deletion runs through the
  // compliance flow, not Better Auth.
  "/update-user",
  "/change-email",
  "/delete-user",
];

export type HaatAuthDeps = {
  /** Drizzle database (postgres.js). Typed loosely so tests can pass a stub. */
  db: Record<string, unknown>;
  appUrl: string;
  secret: string;
  google: { clientId: string; clientSecret: string };
  secureCookies: boolean;
  sendConfirmEmail: (to: string, url: string) => Promise<unknown>;
  sendMagicLinkEmail: (to: string, url: string) => Promise<unknown>;
  upgradeLegacyHash: (match: LegacyMatch) => Promise<void>;
};

export function createHaatAuth(deps: HaatAuthDeps) {
  const appUrl = deps.appUrl.replace(/\/+$/, "");
  return betterAuth({
    appName: "haat",
    baseURL: appUrl,
    basePath: "/api/auth",
    secret: deps.secret,
    trustedOrigins: trustedOriginsFor(appUrl),
    telemetry: { enabled: false },
    database: drizzleAdapter(deps.db, {
      provider: "pg",
      schema: AUTH_TABLES,
      // Sign-up writes the user and its credential account together.
      transaction: true,
    }),
    user: {
      modelName: "auth_users",
      additionalFields: {
        // Set server-side only (lib/auth/haat.ts); never from a request body.
        intent: { type: "string", required: false, input: false },
      },
    },
    session: {
      modelName: "auth_sessions",
      expiresIn: SESSION_EXPIRES_IN,
      updateAge: DAY,
      cookieCache: { enabled: true, maxAge: SESSION_COOKIE_CACHE_MAX_AGE },
    },
    account: {
      modelName: "auth_accounts",
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        // No trusted providers: a Google sign-in links to an existing
        // account with the same email only when Google reports that email
        // verified (and the local account's email is verified too — Better
        // Auth's default). An unverified email is never linked.
        trustedProviders: [],
        allowDifferentEmails: false,
      },
    },
    verification: { modelName: "auth_verifications" },
    emailAndPassword: {
      enabled: true,
      // Supabase ran with "confirm email" on: no session until confirmed.
      requireEmailVerification: true,
      minPasswordLength: 8,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      password: {
        hash: hashPassword,
        verify: createPasswordVerifier(deps.upgradeLegacyHash),
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      // A correct password on an unconfirmed account mails a fresh link
      // (lib/auth/haat.ts reports it). Without this an expired or lost
      // confirmation email leaves only the magic link, which wipes the
      // account's unproven password and Google link.
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: DAY,
      sendVerificationEmail: async ({ user, url }) => {
        await deps.sendConfirmEmail(user.email, url);
      },
    },
    socialProviders: {
      google: {
        clientId: deps.google.clientId,
        clientSecret: deps.google.clientSecret,
      },
    },
    rateLimit: {
      enabled: true,
      // Counters live in Postgres: an in-memory Map is per serverless
      // instance and would not hold across Vercel functions.
      storage: "database",
      modelName: "auth_rate_limits",
      window: 60,
      max: 100,
      customRules: {
        // At most 3 resends per window. Its window is also the longest any
        // auth_rate_limits counter uses (lib/auth/limits.ts): Better Auth
        // prunes counter rows older than its longest window, so a shorter
        // one would reset the Server Action guards' counters early.
        "/send-verification-email": { window: LONGEST_AUTH_WINDOW_SECONDS, max: 3 },
      },
    },
    disabledPaths: HTTP_DISABLED_PATHS,
    onAPIError: {
      // Failures before a flow's own error URL is known (e.g. a mangled
      // OAuth state) still land on our completion route, which turns the
      // code into a sentence on /login.
      errorURL: `${appUrl}${COMPLETE_PATH}`,
    },
    advanced: {
      cookiePrefix: "haat",
      useSecureCookies: deps.secureCookies,
      database: { generateId: "uuid" },
      ipAddress: {
        // Vercel stamps x-real-ip (and a single-value x-forwarded-for) at
        // the edge — the same headers lib/security/client-ip.ts trusts.
        ipAddressHeaders: ["x-real-ip", "x-forwarded-for"],
      },
    },
    plugins: [
      magicLink({
        // Supabase's magic links lasted an hour; keep that.
        expiresIn: 60 * 60,
        // Only a hash of the token sits in the database.
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }) => {
          await deps.sendMagicLinkEmail(email, url);
        },
      }),
      // Must stay last: copies Set-Cookie from auth.api calls in Server
      // Actions onto the Next response.
      nextCookies(),
    ],
  });
}

export type HaatAuth = ReturnType<typeof createHaatAuth>;

/**
 * Re-hash a password that just matched an imported bcrypt hash. The bcrypt
 * hash is unique (random salt), so it identifies the credential row.
 */
async function upgradeLegacyHash({ legacyHash, password }: LegacyMatch): Promise<void> {
  const next = await hashPassword(password);
  await db
    .update(authAccounts)
    .set({ password: next, updatedAt: new Date() })
    .where(and(eq(authAccounts.providerId, "credential"), eq(authAccounts.password, legacyHash)));
}

let instance: HaatAuth | null = null;

/** The app's Better Auth instance. Throws outside AUTH_PROVIDER=haat. */
export function getAuth(): HaatAuth {
  if (env.AUTH_PROVIDER !== "haat") {
    throw new Error("Better Auth is only active when AUTH_PROVIDER=haat.");
  }
  if (!instance) {
    // Presence of all three is enforced by lib/env when AUTH_PROVIDER=haat.
    instance = createHaatAuth({
      db: db as unknown as Record<string, unknown>,
      appUrl: env.NEXT_PUBLIC_APP_URL,
      secret: env.BETTER_AUTH_SECRET as string,
      google: {
        clientId: env.GOOGLE_CLIENT_ID as string,
        clientSecret: env.GOOGLE_CLIENT_SECRET as string,
      },
      secureCookies:
        env.NODE_ENV === "production" || env.NEXT_PUBLIC_APP_URL.startsWith("https://"),
      sendConfirmEmail,
      sendMagicLinkEmail,
      upgradeLegacyHash,
    });
  }
  return instance;
}
