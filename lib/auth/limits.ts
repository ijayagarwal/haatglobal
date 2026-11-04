/**
 * Auth limits shared by the Server Action guard (lib/auth/rate-guard.ts),
 * the Better Auth config (lib/auth/better-auth.ts) and the account security
 * actions. Pure constants: no server-only imports, so any of them can read it.
 *
 * AUTH_RATE_LIMIT (lib/security/rate-limit.ts) is the per-IP budget. In haat
 * mode (ADR-014) the Server Actions also count per email address, so a
 * credential-stuffing run spread across many real IPs still hits a ceiling
 * per account, and one inbox cannot be flooded with sign-in links.
 */

import { AUTH_RATE_LIMIT } from "@/lib/security/rate-limit";

export const AUTH_EMAIL_RATE_LIMITS = {
  /** Password attempts against one account. */
  login: { limit: 10, windowSeconds: 15 * 60 },
  /** Sign-in links mailed to one address. */
  magicLink: { limit: 3, windowSeconds: 15 * 60 },
} as const;

/**
 * The longest window any auth_rate_limits counter uses. Better Auth prunes
 * rows older than its own longest configured window, so lib/auth/better-auth.ts
 * configures one at least this long; otherwise live counters would be deleted
 * early and the limit would quietly reset.
 */
export const LONGEST_AUTH_WINDOW_SECONDS = Math.max(
  AUTH_RATE_LIMIT.windowSeconds,
  ...Object.values(AUTH_EMAIL_RATE_LIMITS).map((rule) => rule.windowSeconds),
);

/**
 * Better Auth refuses a sign-in password longer than this, so no form may
 * set one longer (it would lock the account out of password sign-in).
 */
export const MAX_PASSWORD_LENGTH = 128;
