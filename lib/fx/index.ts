import { HardcodedFxProvider } from "./rates";
import type { FxProvider } from "./types";

/**
 * Factory — returns the FX provider chosen by env. `FX_PROVIDER=real` will
 * wire a live source (ExchangeRate-API, openexchangerates, Wise) when it
 * lands; until then we throw loudly so a misconfigured prod environment
 * can't silently fall back to a stale rate sheet.
 */

let singleton: FxProvider | null = null;

export function getFxProvider(): FxProvider {
  if (singleton) return singleton;
  const choice = process.env.FX_PROVIDER ?? "mock";
  if (choice === "real") {
    throw new Error(
      "FX_PROVIDER=real is not yet implemented. Set FX_PROVIDER=mock or wire a real provider in lib/fx/.",
    );
  }
  singleton = new HardcodedFxProvider();
  return singleton;
}

export { convertInrMinor } from "./rates";
export type { Currency, FxProvider, FxRateSnapshot } from "./types";
