/**
 * Redis connection for BullMQ — Plan P4.C026.
 *
 * One shared ioredis instance per process. Connects lazily on first
 * use so importing this module doesn't open a TCP socket at boot.
 *
 * Upstash + BullMQ specifics:
 *   • Connection must be TLS — REDIS_URL is the `rediss://...` endpoint
 *     from the Upstash dashboard, not the HTTP REST URL.
 *   • BullMQ requires `maxRetriesPerRequest: null` so commands wait
 *     for reconnection instead of erroring out during a brief network
 *     blip. Upstash's docs call this out explicitly.
 *   • `enableReadyCheck: false` avoids the optional INFO command that
 *     Upstash's free tier doesn't expose.
 *
 * The factory throws if JOBS_ENABLED=false — callers should use the
 * higher-level `enqueue` helpers which detect the flag and fall back
 * to inline execution. Reaching this from disabled-jobs land would be
 * a structural bug.
 */

import { env } from "@/lib/env";

/**
 * Connection options BullMQ + Workers consume. We pass a plain object
 * instead of an ioredis instance because BullMQ vendors its own
 * ioredis subdep — passing our top-level instance hits a structurally-
 * different type at the boundary. The plain-object form sidesteps the
 * clash and lets BullMQ construct its own Redis client from these
 * exact settings.
 */
export function getJobsConnectionOptions(): {
  url: string;
  maxRetriesPerRequest: null;
  enableReadyCheck: false;
} {
  if (!env.JOBS_ENABLED) {
    throw new Error(
      "getJobsConnectionOptions called with JOBS_ENABLED=false. Callers must check `areJobsEnabled()` first + fall back to inline execution.",
    );
  }
  if (!env.REDIS_URL) {
    throw new Error(
      "REDIS_URL is missing despite JOBS_ENABLED=true (env validator should have caught this).",
    );
  }
  return {
    url: env.REDIS_URL,
    maxRetriesPerRequest: null, // required by BullMQ
    enableReadyCheck: false, // Upstash-compatible
  };
}

export function areJobsEnabled(): boolean {
  return env.JOBS_ENABLED;
}
