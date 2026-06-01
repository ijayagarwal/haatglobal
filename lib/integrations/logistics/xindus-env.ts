/**
 * Env-bound construction. xindus.ts stays free of @/lib/env imports
 * so unit tests pull the class + pure helpers without dragging the
 * env validator into jsdom (CLAUDE.md HARD RULE).
 */

import { env } from "@/lib/env";
import { XindusLogisticsProvider } from "./xindus";

export function createXindusProviderFromEnv(): XindusLogisticsProvider {
  const apiKey = env.XINDUS_API_KEY;
  const baseUrl = env.XINDUS_BASE_URL;
  if (!apiKey || !baseUrl) {
    throw new Error(
      "XindusLogisticsProvider requested but credentials are missing. Set LOGISTICS_PROVIDER=xindus only with XINDUS_API_KEY + XINDUS_BASE_URL populated.",
    );
  }
  return new XindusLogisticsProvider({ apiKey, baseUrl });
}
