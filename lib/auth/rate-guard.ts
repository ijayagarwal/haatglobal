import "server-only";

/**
 * Rate-limit guards for the auth Server Actions (Build Spec §16.1).
 *
 * guardAuthRateLimit — per client IP: 5 attempts / 5 min per namespace; on
 *   exceed returns a brand-voice 429-style AuthActionState that the caller
 *   fans into its `_prev` slot.
 * guardAuthEmailRateLimit — haat mode only: per email address, with the
 *   budgets in lib/auth/limits.ts.
 *
 * AUTH_PROVIDER=supabase — the in-memory per-IP limiter alone, as before;
 *   Supabase Auth's own server-side throttles sit behind it.
 * AUTH_PROVIDER=haat — those throttles are gone, and Better Auth's own
 *   limiter runs only for HTTP requests to /api/auth (not for auth.api calls
 *   from these Server Actions). An in-memory Map is per serverless instance,
 *   so a database counter (auth_rate_limits, the table Better Auth's limiter
 *   uses) backs it up (ADR-014). If that query fails the guard fails open to
 *   the in-memory answer: a limiter outage must not take sign-in down with it.
 */

import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { type Database, db } from "@/lib/db/client";
import { authRateLimits } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { captureException } from "@/lib/observability/capture";
import { AUTH_RATE_LIMIT, checkRateLimit } from "@/lib/security/rate-limit";
import type { AuthActionState } from "./schemas";

/**
 * The client address these limits key on. Vercel stamps x-real-ip and
 * overwrites x-forwarded-for at its edge, so a client cannot forge either.
 * Unlike lib/security/client-ip.ts this never reads CF-Connecting-IP:
 * haatglobal.com is not behind Cloudflare, so nothing strips that header and
 * a client could send a fresh value per request to get a fresh bucket each
 * time. Exported for tests.
 */
export function authClientIp(hdr: { get(name: string): string | null | undefined }): string {
  const real = hdr.get("x-real-ip")?.trim();
  if (real) return real;
  const first = hdr.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first || "unknown";
}

/**
 * Fixed-window counter in auth_rate_limits, one atomic upsert. `last_request`
 * holds the window start for these rows (Better Auth's own rows use it for
 * their last hit; the key prefix keeps the two apart). Better Auth prunes
 * rows older than its longest configured window — lib/auth/better-auth.ts
 * configures one of LONGEST_AUTH_WINDOW_SECONDS, so a live window is never
 * pruned early. Exported for tests (SQL shape).
 */
export function durableHitQuery(
  database: Pick<Database, "insert">,
  key: string,
  now: number,
  windowMs: number,
) {
  const expired = sql`${authRateLimits.lastRequest} <= ${now - windowMs}`;
  return database
    .insert(authRateLimits)
    .values({ key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: authRateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${authRateLimits.count} + 1 end`,
        lastRequest: sql`case when ${expired} then ${now} else ${authRateLimits.lastRequest} end`,
      },
    })
    .returning({ count: authRateLimits.count, lastRequest: authRateLimits.lastRequest });
}

async function consumeDurable(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ ok: true } | { ok: false; retryAfterSeconds: number }> {
  const now = Date.now();
  const windowMs = windowSeconds * 1_000;
  const [row] = await durableHitQuery(db, key, now, windowMs);
  if (!row || row.count <= limit) return { ok: true };
  return {
    ok: false,
    retryAfterSeconds: Math.max(1, Math.ceil((Number(row.lastRequest) + windowMs - now) / 1_000)),
  };
}

function limited(retryAfterSeconds: number): AuthActionState {
  return {
    ok: false,
    message: `Hold for ${retryAfterSeconds} seconds — too many attempts from this address.`,
  };
}

/** In-memory first, then (haat mode) the shared database counter. */
async function guard(
  namespace: string,
  key: string,
  rule: { limit: number; windowSeconds: number },
): Promise<AuthActionState | null> {
  const verdict = checkRateLimit({ namespace, key, ...rule });
  if (!verdict.ok) return limited(verdict.retryAfterSeconds);
  if (env.AUTH_PROVIDER !== "haat") return null;

  try {
    const durable = await consumeDurable(`app:${namespace}:${key}`, rule.limit, rule.windowSeconds);
    return durable.ok ? null : limited(durable.retryAfterSeconds);
  } catch (err) {
    captureException(err, { area: "auth", action: "rate-limit" });
    return null;
  }
}

export async function guardAuthRateLimit(namespace: string): Promise<AuthActionState | null> {
  return guard(namespace, authClientIp(await headers()), AUTH_RATE_LIMIT);
}

/**
 * Per-address budget (haat mode only; a no-op under Supabase, whose own
 * per-account throttles still apply). Call it after the email is validated
 * and lowercased. The key holds a SHA-256 of the address, never the address.
 */
export async function guardAuthEmailRateLimit(
  namespace: string,
  email: string,
  rule: { limit: number; windowSeconds: number },
): Promise<AuthActionState | null> {
  if (env.AUTH_PROVIDER !== "haat") return null;
  const digest = createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  return guard(`${namespace}:email`, digest, rule);
}
