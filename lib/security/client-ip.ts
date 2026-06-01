/**
 * Resolve the calling client IP from a NextRequest. Plan P4.C082.
 *
 * Pure helper — preserves no state, no Next-specific imports. The
 * server action wrapper passes `headers()` directly so this stays
 * testable.
 *
 * Order of trust:
 *   1. CF-Connecting-IP / Vercel x-real-ip — set by the edge to
 *      the *true* client IP, never spoofable from the public
 *      internet because the platform stamps it as the request
 *      enters.
 *   2. x-forwarded-for first segment — fallback for self-hosted
 *      deployments behind a reverse proxy.
 *   3. "unknown" — last resort so we still rate-limit (the global
 *      counter for "unknown" is the safe failure mode).
 */

export function resolveClientIp(headers: { get(name: string): string | null | undefined }): string {
  const cf = headers.get("cf-connecting-ip");
  if (cf) return cf;
  const real = headers.get("x-real-ip");
  if (real) return real;
  const fwd = headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  return "unknown";
}
