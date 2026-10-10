import "server-only";

/**
 * Seller-side price writes. Every path that stores a price a seller typed —
 * the listing editor (save, autosave, publish), bulk CSV, variants, AI
 * suggestions, duplicate — goes through these helpers, so the seller price
 * and the buyer list price can only ever be written together and in step
 * with the current margin.
 */

import { listPriceFromSellerPrice } from "@/lib/pricing/markup";
import { currentMarkupBps } from "@/lib/settings";

/** Product price columns for a seller price entered in whole rupees. */
export async function productPriceColumns(
  sellerRupees: number,
): Promise<{ sellerPriceInr: number; basePriceInr: number }> {
  const markupBps = await currentMarkupBps();
  const sellerPriceInr = Math.round(sellerRupees * 100);
  return { sellerPriceInr, basePriceInr: listPriceFromSellerPrice(sellerPriceInr, markupBps) };
}

/** Variant delta columns for a seller delta in whole rupees (0 → inherit). */
export async function variantDeltaColumns(
  deltaRupees: number,
  markupBps?: number,
): Promise<{ sellerPriceDeltaInr: number | null; priceDeltaInr: number | null }> {
  if (!deltaRupees) return { sellerPriceDeltaInr: null, priceDeltaInr: null };
  const bps = markupBps ?? (await currentMarkupBps());
  const sellerPriceDeltaInr = Math.round(deltaRupees * 100);
  return { sellerPriceDeltaInr, priceDeltaInr: listPriceFromSellerPrice(sellerPriceDeltaInr, bps) };
}
