/**
 * Maintenance window: who gets through (ADR-014 cutover).
 *
 * With MAINTENANCE_MODE on, proxy.ts asks decideMaintenance() about every
 * matched request before doing anything else:
 *
 *   pass  → carry on as normal. Maintenance is off, the path is exempt
 *           (GET /api/v1/health, so uptime checks still see the app), or
 *           the request carries a valid bypass cookie.
 *   grant → the operator opened a page with ?maintenance_bypass=<token>.
 *           Set the bypass cookie and redirect to the same URL without the
 *           parameter, so the token does not sit in history or analytics.
 *   hold  → 503. JSON for /api/* (webhooks and cron included, so providers
 *           retry later and nothing writes while the database is copied),
 *           the "back shortly" page for everything else.
 *
 * The cookie holds HMAC-SHA256(key = token, data = BYPASS_CONTEXT) as hex,
 * never the raw token. Both the cookie and the ?maintenance_bypass value are
 * compared as digests in constant time. Web Crypto only (no node:crypto), so
 * this runs on the proxy whichever runtime it is deployed to.
 *
 * Pure apart from Web Crypto: no env, no Next imports. response.ts turns a
 * decision into a NextResponse.
 */

export const MAINTENANCE_BYPASS_PARAM = "maintenance_bypass";
export const MAINTENANCE_BYPASS_COOKIE = "haat_maintenance_bypass";
/** Long enough for a rehearsal or a late cutover; the flag itself ends the window. */
export const MAINTENANCE_BYPASS_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 12;
/** Sent as Retry-After; matches "about half an hour" on the page. */
export const MAINTENANCE_RETRY_AFTER_SECONDS = 1800;

// Versioned so a change to the derivation invalidates old cookies.
const BYPASS_CONTEXT = "haat:maintenance-bypass:v1";
// No legitimate token is this long; refuse before hashing.
const MAX_SUPPLIED_TOKEN_LENGTH = 512;

// Paths that keep working during maintenance. Exact match (one trailing
// slash tolerated): /api/v1/healthz or /api/v1/health/x are still held.
const EXEMPT_PATHS = new Set(["/api/v1/health"]);

export function isMaintenanceExempt(pathname: string): boolean {
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return EXEMPT_PATHS.has(path);
}

/** /api and everything below it answers JSON; the rest gets the page. */
export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

/**
 * Equal-length strings are compared without an early exit. A length mismatch
 * returns false; the lengths compared here are digest lengths, which are public.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    // charCodeAt past the end is NaN; `| 0` turns it into 0.
    diff |= (a.charCodeAt(i) | 0) ^ (b.charCodeAt(i) | 0);
  }
  return diff === 0;
}

const encoder = new TextEncoder();

/** The bypass cookie value for `token`: 64 lowercase hex characters. */
export async function bypassDigest(token: string): Promise<string> {
  if (!token) throw new Error("bypassDigest: token must not be empty");
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(token),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(BYPASS_CONTEXT));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

export type MaintenanceDecision =
  | { action: "pass" }
  | { action: "grant"; location: string; cookieValue: string }
  | { action: "hold"; format: "json" | "html" };

export type MaintenanceInput = {
  /** env.MAINTENANCE_MODE */
  enabled: boolean;
  /** env.MAINTENANCE_BYPASS_TOKEN; unset → nobody bypasses. */
  bypassToken: string | undefined;
  method: string;
  /** The full request URL. */
  url: URL;
  /** Value of the MAINTENANCE_BYPASS_COOKIE request cookie, if any. */
  bypassCookie: string | undefined;
};

const PASS: MaintenanceDecision = { action: "pass" };

export async function decideMaintenance(input: MaintenanceInput): Promise<MaintenanceDecision> {
  if (!input.enabled) return PASS;

  const { pathname } = input.url;
  if (isMaintenanceExempt(pathname)) return PASS;

  if (input.bypassToken) {
    const expected = await bypassDigest(input.bypassToken);

    // Only a page visit (GET/HEAD) can trade the token for a cookie. A
    // redirect would replay a POST body, and nothing legitimate POSTs it.
    const supplied = input.url.searchParams.get(MAINTENANCE_BYPASS_PARAM);
    const method = input.method.toUpperCase();
    if (
      supplied &&
      supplied.length <= MAX_SUPPLIED_TOKEN_LENGTH &&
      (method === "GET" || method === "HEAD") &&
      constantTimeEqual(await bypassDigest(supplied), expected)
    ) {
      const location = new URL(input.url.href);
      location.searchParams.delete(MAINTENANCE_BYPASS_PARAM);
      return { action: "grant", location: location.href, cookieValue: expected };
    }

    if (input.bypassCookie && constantTimeEqual(input.bypassCookie, expected)) return PASS;
  }

  return { action: "hold", format: isApiPath(pathname) ? "json" : "html" };
}
