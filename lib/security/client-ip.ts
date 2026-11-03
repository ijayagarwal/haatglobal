/**
 * Resolve the calling client IP from a NextRequest. Plan P4.C082.
 *
 * Pure helper — preserves no state, no Next-specific imports. The
 * server action wrapper passes `headers()` directly so this stays
 * testable.
 *
 * Order of trust:
 *   1. x-real-ip — Vercel stamps it with the true client IP as the
 *      request enters its edge, so the public internet cannot forge it.
 *   2. x-forwarded-for first segment — Vercel overwrites this header
 *      too; also the fallback for self-hosted reverse proxies.
 *   3. "unknown" — last resort so we still rate-limit (the global
 *      counter for "unknown" is the safe failure mode).
 *
 * CF-Connecting-IP is deliberately ignored: haatglobal.com is not behind
 * Cloudflare, so that header comes straight from the client and would let
 * anyone pick a fresh rate-limit bucket per request. Same rule as
 * lib/auth/rate-guard.ts authClientIp.
 */

export function resolveClientIp(headers: { get(name: string): string | null | undefined }): string {
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real;
  const fwd = headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  return "unknown";
}
