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
import { MockLogisticsProvider } from "./mock";
import type { LogisticsProvider } from "./types";
import { createXindusProviderFromEnv } from "./xindus-env";

let singleton: LogisticsProvider | null = null;

/**
 * Return the active LogisticsProvider singleton. Until multi-carrier
 * routing lands, this is just an env switch.
 */
export function getLogisticsProvider(): LogisticsProvider {
  if (singleton) return singleton;
  switch (env.LOGISTICS_PROVIDER) {
    case "xindus":
      singleton = createXindusProviderFromEnv();
      break;
    case "mock":
      singleton = new MockLogisticsProvider();
      break;
  }
  return singleton;
}

/** Test-only: drop the singleton so a new env can be picked up. */
export function _resetLogisticsRouterForTests(): void {
  singleton = null;
}
