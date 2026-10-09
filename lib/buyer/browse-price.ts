/**
 * Price-band filter → INR bounds. Pure.
 *
 * Buyers filter in the currency they SEE. A card shows
 * round(basePriceInr × rate) minor units (lib/pricing/display-price.ts), so
 * "up to $100" must keep exactly the listings whose card reads $100.00 or
 * less — the bounds below invert that rounding instead of converting the
 * dollar figure loosely and letting a $100.01 piece slip in.
 */

import { staticFxSnapshot } from "@/lib/fx/rates";
import type { FxRateSnapshot } from "@/lib/fx/types";
import type { BrowseFilters } from "./browse-query";

export function priceBoundsInrMinor(
  f: Pick<BrowseFilters, "priceMin" | "priceMax" | "priceCurrency">,
  snapshot: FxRateSnapshot = staticFxSnapshot(),
): { min: number | null; max: number | null } {
  const rate = f.priceCurrency === "INR" ? 1 : snapshot.ratesPerInrMinor[f.priceCurrency];
  if (!rate || rate <= 0) return { min: null, max: null };
  // displayed = round(inr × rate):
  //   displayed ≥ m  ⇔  inr ≥ (m − 0.5) / rate
  //   displayed ≤ M  ⇔  inr < (M + 0.5) / rate
  const min =
    f.priceMin === null ? null : Math.max(0, Math.ceil((f.priceMin * 100 - 0.5) / rate - 1e-9));
  const max = f.priceMax === null ? null : Math.ceil((f.priceMax * 100 + 0.5) / rate - 1e-9) - 1;
  return { min, max: max === null ? null : Math.max(0, max) };
}
