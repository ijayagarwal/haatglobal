/**
 * Fixed-window rate limiter — Plan P4.C082, Build Spec §16.1.
 *
 * Sliding/leaky-bucket implementations are nicer but the spec asks
 * for "5 attempts per 5 minutes per IP" — a fixed window does that
 * with zero infra. Storage:
 *   • In-memory Map per process at MVP (good enough for one-region
 *     Vercel / single Node).
 *   • Redis swap is one-file (BACKLOG — same shape Upstash already
 *     ships when JOBS_ENABLED).
 *
 * The function is intentionally synchronous + side-effect-free apart
 * from the Map mutation; tests can pin the clock via the `now`
 * parameter.
 *
 * Pure module so unit tests don't drag Next/Redis in.
 */

export type RateLimitVerdict =
  | { ok: true; remaining: number }
  | { ok: false; retryAfterSeconds: number; resetAt: number };

type Bucket = { count: number; resetAt: number };

const stores = new Map<string, Map<string, Bucket>>();

/**
 * Resolve a per-namespace storage Map. One namespace per logical
 * endpoint so a buyer's login budget doesn't bleed into their
 * signup budget.
 */
function storeFor(namespace: string): Map<string, Bucket> {
  let s = stores.get(namespace);
  if (!s) {
    s = new Map();
    stores.set(namespace, s);
  }
  return s;
}

/**
 * Check + record an attempt. Returns ok when the caller is within
 * the budget; otherwise returns the seconds until the window resets.
 *
 * IMPORTANT: this counts the current attempt — call it BEFORE the
 * sensitive action so a flood doesn't briefly succeed.
 */
export function checkRateLimit(opts: {
  namespace: string;
  key: string;
  /** Max attempts per window. */
  limit: number;
  /** Window length in seconds. */
  windowSeconds: number;
  /** Clock — injectable for tests. */
  now?: number;
}): RateLimitVerdict {
  const now = opts.now ?? Date.now();
  const store = storeFor(opts.namespace);
  const bucket = store.get(opts.key);
  const resetAt = now + opts.windowSeconds * 1_000;

  if (!bucket || bucket.resetAt <= now) {
    store.set(opts.key, { count: 1, resetAt });
    return { ok: true, remaining: opts.limit - 1 };
  }
  if (bucket.count >= opts.limit) {
    return {
      ok: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1_000)),
      resetAt: bucket.resetAt,
    };
  }
  bucket.count += 1;
  return { ok: true, remaining: opts.limit - bucket.count };
}

/** Tests + admin reset for a specific (namespace, key). */
export function _resetRateLimitForTests(namespace?: string): void {
  if (!namespace) {
    stores.clear();
    return;
  }
  stores.delete(namespace);
}

/**
 * Standard auth-endpoint policy: 5 attempts / 5 minutes per IP
 * (Build Spec §16.1).
 */
export const AUTH_RATE_LIMIT = { limit: 5, windowSeconds: 300 } as const;
