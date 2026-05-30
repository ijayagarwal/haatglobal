import { MockLogisticsProvider } from "./mock";
import type { LogisticsProvider } from "./types";

/**
 * Factory — returns the LogisticsProvider chosen by env. `LOGISTICS_PROVIDER=real`
 * (the eventual router that picks cheapest valid carrier across Xindus / DHL /
 * FedEx / India Post) isn't wired yet; we throw loudly so a prod misconfig
 * doesn't silently fall back to the mock matrix.
 */

let singleton: LogisticsProvider | null = null;

export function getLogisticsProvider(): LogisticsProvider {
  if (singleton) return singleton;
  const choice = process.env.LOGISTICS_PROVIDER ?? "mock";
  if (choice === "real") {
    throw new Error(
      "LOGISTICS_PROVIDER=real is not yet implemented. Set LOGISTICS_PROVIDER=mock or wire a real provider in lib/integrations/logistics/.",
    );
  }
  singleton = new MockLogisticsProvider();
  return singleton;
}

export type {
  LogisticsProvider,
  LogisticsRate,
  LogisticsRateInput,
  LogisticsRateMiss,
  LogisticsRateResult,
} from "./types";
