/**
 * Hardcoded INR-base FX rates for MVP.
 *
 * Manually refreshed weekly per Build Spec §8.2 / §17.3. Real ExchangeRate-API
 * swap is a one-file change in `lib/fx/index.ts` — drop in
 * `RealtimeFxProvider` and route via env flag.
 *
 * All rates are "how many target-MINOR units per 1 INR-MINOR unit":
 *   • 1 INR ≈ 0.0106 USD  →  1 paisa ≈ 0.0106 cents  →  rate = 0.0106
 *
 * Why integers-via-minor-units? Currency arithmetic in floats accumulates
 * error in long pipelines. Minor units stay integer through subtotal +
 * shipping + duty + tax; the float multiplication happens once per FX
 * conversion and gets `Math.round`'d on the spot.
 */

import type { Currency, FxProvider, FxRateSnapshot } from "./types";

// Refreshed 2026-06-28. Hand-maintained; weekly drift is acceptable at MVP.
// Each line comment shows the pegged INR cost of one foreign unit; the rate
// is its reciprocal (target-minor per INR-minor). The rupee strengthened vs
// the prior same-day sheet, so foreign units cost fewer rupees and rates rise.
const RATES: Record<Currency, number> = {
  INR: 1.0,
  USD: 0.0106, // 1 INR ≈ $0.0106 (1 USD ≈ 94.36 INR)
  EUR: 0.00931, // 1 INR ≈ €0.00931 (1 EUR ≈ 107.39 INR)
  GBP: 0.00802, // 1 INR ≈ £0.00802 (1 GBP ≈ 124.62 INR)
  AED: 0.03893, // 1 INR ≈ AED 0.03893 (1 AED ≈ 25.69 INR)
  CAD: 0.01505, // 1 INR ≈ CAD 0.01505 (1 CAD ≈ 66.46 INR)
  AUD: 0.01534, // 1 INR ≈ AUD 0.01534 (1 AUD ≈ 65.19 INR)
  SGD: 0.01371, // 1 INR ≈ SGD 0.01371 (1 SGD ≈ 72.93 INR)
};

const SNAPSHOT: FxRateSnapshot = {
  base: "INR",
  ratesPerInrMinor: RATES,
  refreshedAt: "2026-06-28T00:00:00Z",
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
