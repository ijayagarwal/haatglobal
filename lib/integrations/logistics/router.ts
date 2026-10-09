/**
 * Logistics router — Plan P4.C033.
 *
 * For now: one active provider per deployment, chosen by env. The
 * router is the seam every caller goes through so when we add
 * DHL / FedEx / India Post providers, the "cheapest valid carrier"
 * heuristic per (destination, weight, value) lives here without
 * touching call sites.
 *
 * The router is also where rate-cache + parallel-quote fan-out
 * will live (deferred to a follow-up backlog item).
 */

import { env } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import { createDhlProviderFromEnv } from "./dhl-env";
import { createFedExProviderFromEnv } from "./fedex-env";
import { createIndiaPostProviderFromEnv } from "./indiapost-env";
import { MockLogisticsProvider } from "./mock";
import { createMultiCarrierRouterFromEnv } from "./multi-carrier-env";
import type { LogisticsProvider } from "./types";
import { createXindusProviderFromEnv } from "./xindus-env";

let singleton: LogisticsProvider | null = null;

/**
 * Return the active LogisticsProvider singleton. Multi-carrier routing
 * (cheapest-valid carrier per shipment) is the production target; the
 * single-carrier cases below remain for runbook / parity testing.
 */
export function getLogisticsProvider(): LogisticsProvider {
  if (singleton) return singleton;
  switch (env.LOGISTICS_PROVIDER) {
    case "xindus":
      singleton = createXindusProviderFromEnv();
      break;
    case "dhl":
      singleton = createDhlProviderFromEnv();
      break;
    case "fedex":
      singleton = createFedExProviderFromEnv();
      break;
    case "indiapost":
      singleton = createIndiaPostProviderFromEnv();
      break;
    case "multi":
      singleton = createMultiCarrierRouterFromEnv();
      break;
    case "mock":
      // "mock" = no carrier API: checkout charges haat's own rate card,
      // which admins edit at /admin/settings/shipping.
      singleton = new MockLogisticsProvider(() => getSettings("shipping"));
      break;
  }
  return singleton;
}

/** Test-only: drop the singleton so a new env can be picked up. */
export function _resetLogisticsRouterForTests(): void {
  singleton = null;
}
