/**
 * Post-auth completion for AUTH_PROVIDER=haat — the decision half of
 * app/auth/complete/route.ts, kept pure so it is unit-tested.
 *
 * Better Auth sends every browser round-trip (email confirmation, magic
 * link, Google) back to /auth/complete?next=… with the session cookie
 * already set, or with ?error=<code> when it failed (passed on to /login as
 * a known code only — never raw query text). The route then does
 * what app/auth/callback does in Supabase mode: make sure the profile row
 * exists (seller intent → type seller), welcome a brand-new account, and
 * land the user on a validated same-site path.
 */

import { safeInternalPath } from "@/lib/security/safe-path";
import type { AuthUser } from "./auth-user";

export const COMPLETE_PATH = "/auth/complete";

/** Where the seller funnel resumes after an email confirmation. */
export const SELLER_RESUME_PATH = "/seller/signup/business";

/** Absolute completion URL — Better Auth's callbackURL for every flow. */
export function completionUrl(appUrl: string, next?: string): string {
  const base = `${appUrl.replace(/\/+$/, "")}${COMPLETE_PATH}`;
  const safe = safeInternalPath(next);
  return safe === "/" ? base : `${base}?next=${encodeURIComponent(safe)}`;
}

/**
 * Better Auth error codes → the sentence for each. Unknown codes fall back
 * to the same line Supabase mode uses. A Map, so a code such as
 * "constructor" from the query string can never hit Object.prototype.
 */
const ERROR_MESSAGES = new Map<string, string>([
  ["INVALID_TOKEN", "That link has already been used or is not valid. Request a new one."],
  ["TOKEN_EXPIRED", "That link has expired. Request a new one."],
  ["EXPIRED_TOKEN", "That link has expired. Request a new one."],
  [
    "account_not_linked",
    "This email already has a haat account. Sign in with your password or an email link instead.",
  ],
  ["email_not_verified", "Confirm your email first — check your inbox for the link."],
]);
const GENERIC_ERROR = "Could not complete sign-in.";
/** The code /login receives for any error not in the table above. */
export const UNKNOWN_ERROR_CODE = "unknown";

/** The sentence for a code from /login?error= (any string is safe here). */
export function completionErrorMessage(code: string): string {
  return ERROR_MESSAGES.get(code) ?? GENERIC_ERROR;
}

/** What /auth/complete passes on in /login?error=: a known code, else "unknown". */
export function loginErrorCode(code: string): string {
  return ERROR_MESSAGES.has(code) ? code : UNKNOWN_ERROR_CODE;
}

export type CompletionPlan =
  | { kind: "redirect"; to: string }
  | {
      kind: "complete";
      user: AuthUser;
      /** Profile type for a brand-new profile row (seller intent). */
      profileType?: "seller";
      /** Which welcome email a just-created profile gets. */
      welcome: "buyer" | "seller";
      to: string;
    };

export function planCompletion(input: {
  error: string | null;
  next: string | null;
  user: AuthUser | null;
}): CompletionPlan {
  let next = safeInternalPath(input.next);

  if (input.error) {
    const query = new URLSearchParams({ error: loginErrorCode(input.error) });
    if (next !== "/") query.set("next", next);
    return { kind: "redirect", to: `/login?${query}` };
  }
  // No session: an already-used confirmation link, or a cookie the browser
  // refused. Sign in and carry on to the same place.
  if (!input.user) {
    return { kind: "redirect", to: `/login?next=${encodeURIComponent(next)}` };
  }

  const seller = input.user.intent === "seller";
  // Seller-intent resume (same rule as app/auth/callback): a confirmation
  // that lands on the bare homepage resumes onboarding instead of stranding
  // the new seller on the storefront.
  if (seller && next === "/") next = SELLER_RESUME_PATH;

  return {
    kind: "complete",
    user: input.user,
    ...(seller ? { profileType: "seller" as const } : {}),
    welcome: seller ? "seller" : "buyer",
    to: next,
  };
}

/**
 * Origins Better Auth trusts for callback URLs and the Origin header: the
 * app URL and its www/apex twin, so a visitor on either host can sign in.
 */
export function trustedOriginsFor(appUrl: string): string[] {
  const url = new URL(appUrl);
  const origins = [url.origin];
  const host = url.hostname;
  const isLocal = host === "localhost" || /^[\d.]+$/.test(host) || host.includes(":");
  if (!isLocal) {
    const twin = host.startsWith("www.") ? host.slice(4) : `www.${host}`;
    origins.push(`${url.protocol}//${twin}${url.port ? `:${url.port}` : ""}`);
  }
  return origins;
}
