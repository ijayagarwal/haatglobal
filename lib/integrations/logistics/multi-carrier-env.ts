/**
 * Env-bound factory for MultiCarrierRouter — Plan P4.C038.
 *
 * Inspects which carriers have full credentials in env and builds a
 * router over only the ones that are wired. This file imports @/lib/env,
 * so it stays out of the pure module (multi-carrier.ts).
 */

import { env } from "@/lib/env";
import { createDhlProviderFromEnv } from "./dhl-env";
import { createFedExProviderFromEnv } from "./fedex-env";
import { createIndiaPostProviderFromEnv } from "./indiapost-env";
import { MultiCarrierRouter } from "./multi-carrier";
import type { LogisticsProvider } from "./types";
import { createXindusProviderFromEnv } from "./xindus-env";

export function createMultiCarrierRouterFromEnv(): MultiCarrierRouter {
  const providers: LogisticsProvider[] = [];

  if (env.XINDUS_API_KEY && env.XINDUS_BASE_URL) {
    providers.push(createXindusProviderFromEnv());
  }
  if (env.DHL_API_KEY && env.DHL_BASE_URL && env.DHL_ACCOUNT_NUMBER) {
    providers.push(createDhlProviderFromEnv());
  }
  if (env.FEDEX_API_KEY && env.FEDEX_API_SECRET && env.FEDEX_ACCOUNT_NUMBER && env.FEDEX_BASE_URL) {
    providers.push(createFedExProviderFromEnv());
  }
  if (env.INDIAPOST_API_KEY && env.INDIAPOST_BASE_URL) {
    providers.push(createIndiaPostProviderFromEnv());
  }

  if (providers.length === 0) {
    throw new Error(
      "MultiCarrierRouter requested but no carrier credentials are configured. Set at least one of XINDUS / DHL / FEDEX / INDIAPOST credential blocks in env.",
    );
  }
  return new MultiCarrierRouter(providers);
}
