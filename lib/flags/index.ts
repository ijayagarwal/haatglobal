/**
 * Feature flags — env-bound entrypoint. Plan P6.C074.
 *
 * Env-driven flags for emergency disable of risky features
 * without redeploy. Vercel + Supabase both expose env-var
 * editing in the dashboard; updates ripple into the next
 * request without a build.
 *
 * Why env vars + not a database table:
 *
 *   • Read at every request edge — zero DB cost.
 *   • Settings live in version control via .env.example as a
 *     documented contract.
 *   • Flipping in Vercel dashboard takes one second; useful
 *     during incidents (see docs/runbooks/incident-response.md).
 *
 * The pure helpers + the FLAGS registry live in
 * `./registry.ts` so tests don't have to seed the env.
 */

import { env } from "@/lib/env";
import { FLAGS, type FlagKey, readFlag } from "./registry";

export { FLAGS, type FlagKey } from "./registry";

export type FeatureFlagSnapshot = {
  key: string;
  description: string;
  enabled: boolean;
};

/**
 * True iff the flag is enabled. Server-side only; flags are
 * resolved server-side and surface to the client via the
 * Server Component tree.
 */
export function isEnabled(key: FlagKey): boolean {
  const definition = FLAGS[key];
  const value = (env as unknown as Record<string, string | undefined>)[definition.key];
  return readFlag(value);
}

/**
 * Snapshot every flag's current state. Used by `/admin/flags`
 * (BACKLOG) + the war-room email so we can see what's on.
 */
export function snapshotFlags(): FeatureFlagSnapshot[] {
  return (Object.keys(FLAGS) as FlagKey[]).map((k) => ({
    key: FLAGS[k].key,
    description: FLAGS[k].description,
    enabled: isEnabled(k),
  }));
}
