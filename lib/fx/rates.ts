/**
 * Hardcoded INR-base FX rates for MVP.
 *
 * Manually refreshed weekly per Build Spec §8.2 / §17.3. Real ExchangeRate-API
 * swap is a one-file change in `lib/fx/index.ts` — drop in
 * `RealtimeFxProvider` and route via env flag.
 *
 * All rates are "how many target-MINOR units per 1 INR-MINOR unit":
 *   • 1 INR ≈ 0.012 USD  →  1 paisa ≈ 0.012 cents  →  rate = 0.012
 *
 * Why integers-via-minor-units? Currency arithmetic in floats accumulates
 * error in long pipelines. Minor units stay integer through subtotal +
 * shipping + duty + tax; the float multiplication happens once per FX
 * conversion and gets `Math.round`'d on the spot.
 */

import type { Currency, FxProvider, FxRateSnapshot } from "./types";

// Refreshed 2026-05-31. Hand-maintained; weekly drift is acceptable at MVP.
// Use mid-market rates from the open public sources (xe.com / Google).
const RATES: Record<Currency, number> = {
  INR: 1.0,
  USD: 0.012, // 1 INR ≈ $0.012 (1 USD ≈ 83.3 INR)
  EUR: 0.011, // 1 INR ≈ €0.011 (1 EUR ≈ 90.9 INR)
  GBP: 0.0095, // 1 INR ≈ £0.0095 (1 GBP ≈ 105.3 INR)
  AED: 0.044, // 1 INR ≈ AED 0.044 (1 AED ≈ 22.7 INR)
  CAD: 0.0165, // 1 INR ≈ CAD 0.0165 (1 CAD ≈ 60.6 INR)
  AUD: 0.0185, // 1 INR ≈ AUD 0.0185 (1 AUD ≈ 54.1 INR)
  SGD: 0.0162, // 1 INR ≈ SGD 0.0162 (1 SGD ≈ 61.7 INR)
};

const SNAPSHOT: FxRateSnapshot = {
  base: "INR",
  ratesPerInrMinor: RATES,
  refreshedAt: "2026-05-31T00:00:00Z",
  source: "mock",
};

/**
 * Synchronous access to the current rate sheet — for render paths
 * (product cards) that can't await the provider. When a realtime FX
 * provider lands, this becomes a read of its last-cached snapshot;
 * callers don't change.
 */
export function staticFxSnapshot(): FxRateSnapshot {
  return SNAPSHOT;
}

export class HardcodedFxProvider implements FxProvider {
  async getRates(): Promise<FxRateSnapshot> {
    return SNAPSHOT;
  }
}

/**
 * Pure helper — `convertMinor(amountInrMinor, "USD", snapshot)` returns
 * the rounded integer minor-unit amount in the target currency.
 * Exported because the orchestrator + tests both call it.
 */
export function convertInrMinor(
  amountInrMinor: number,
  to: Currency,
  snapshot: FxRateSnapshot,
): number {
  if (to === "INR") return amountInrMinor;
  const rate = snapshot.ratesPerInrMinor[to];
  if (rate === undefined) {
    throw new Error(`Unsupported FX target currency: ${to}`);
  }
  return Math.round(amountInrMinor * rate);
}

/**
 * Convert an arbitrary buyer-currency minor amount to another
 * currency via INR as the base. Used by the Smart Returns router
 * (P4.C058) to express the buyer's line value in USD-equivalent
 * regardless of which currency they paid in.
 */
export function convertMinor(
  amountMinor: number,
  from: Currency,
  to: Currency,
  snapshot: FxRateSnapshot,
): number {
  if (from === to) return amountMinor;
  // Step 1: from → INR. (rate is target-per-INR, so divide.)
  let amountInrMinor: number;
  if (from === "INR") {
    amountInrMinor = amountMinor;
  } else {
    const fromRate = snapshot.ratesPerInrMinor[from];
    if (fromRate === undefined || fromRate === 0) {
      throw new Error(`Unsupported FX source currency: ${from}`);
    }
    amountInrMinor = Math.round(amountMinor / fromRate);
  }
  return convertInrMinor(amountInrMinor, to, snapshot);
}
