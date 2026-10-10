/**
 * The marketplace margin — pure, client-safe.
 *
 * Two prices exist for every piece:
 *
 *   seller price  — what the seller asked for and is paid, in full.
 *                   products.seller_price_inr (+ variant seller_price_delta_inr)
 *   list price    — what every buyer sees and pays for the goods.
 *                   products.base_price_inr (+ variant price_delta_inr)
 *
 *   list = seller × (1 + markup), rounded UP to the whole rupee.
 *
 * The list price is MATERIALISED in base_price_inr rather than computed at
 * read time. Every buyer surface — cards, product page, cart, checkout, the
 * Google feed, JSON-LD, wishlists, search sorting and price filters — already
 * reads that one column, so they cannot drift apart, and the seller price
 * never leaves the server. Seller-side writes go through
 * `listPriceFromSellerPrice`; a markup change reprices the catalogue with the
 * SQL twin of the same formula (lib/pricing/reprice.ts).
 *
 * Rounding: up, to the rupee. A list price of ₹1,248.75 reads as noise to a
 * buyer and can't be charged in INR minor units honestly; rounding UP means
 * haat's margin is never below the stated rate. Integer arithmetic throughout
 * so this and the SQL repricer agree to the paisa.
 */

/** Basis points denominator: 10_000 bps = 100%. */
const BPS = 10_000;

/** Buyer list price (paise) for a seller price (paise) at `markupBps`. */
export function listPriceFromSellerPrice(sellerInrMinor: number, markupBps: number): number {
  if (!Number.isFinite(sellerInrMinor) || sellerInrMinor === 0) return 0;
  // paise × (10_000 + bps) is an exact integer; dividing by 1_000_000 gives
  // rupees (÷100 paise, ÷10_000 bps). Math.ceil is exact when it divides.
  const scaled = Math.round(sellerInrMinor) * (BPS + Math.max(0, Math.round(markupBps)));
  return Math.ceil(scaled / (BPS * 100)) * 100;
}

/**
 * Reverse of the markup for legacy rows that only carry a list price: the
 * seller price that would have produced it (rounded down — never pay a
 * seller more than they could have asked). Used as a fallback only; every
 * row written by current code stores the seller price explicitly.
 */
export function sellerPriceFromListPrice(listInrMinor: number, markupBps: number): number {
  if (!Number.isFinite(listInrMinor) || listInrMinor === 0) return 0;
  return Math.floor((Math.round(listInrMinor) * BPS) / (BPS + Math.max(0, Math.round(markupBps))));
}

/**
 * The seller's price for a row. A row written before the two-price model
 * (and not yet backfilled) has only base_price_inr — and on such a row that
 * column IS the price the seller typed, so it is the seller price. The
 * catalogue repricer converts these rows the next time it runs.
 */
export function effectiveSellerPrice(
  sellerPriceInr: number | null | undefined,
  basePriceInr: number | null | undefined,
): number | null {
  return sellerPriceInr ?? basePriceInr ?? null;
}

/**
 * The split of one unit's list price, for seller-facing explanations
 * ("buyers see ₹1,250 · you receive ₹1,000 · haat margin ₹250").
 */
export function priceBreakdown(sellerInrMinor: number, markupBps: number) {
  const list = listPriceFromSellerPrice(sellerInrMinor, markupBps);
  return { sellerInrMinor, listInrMinor: list, marginInrMinor: list - sellerInrMinor };
}

/**
 * Ambassador commission on goods, INR paise. The base is the SELLER price of
 * what was bought, scaled by the share of the goods the buyer actually paid
 * for after any discount code (a 10%-off code earns 10% less commission —
 * the discount comes out of the same margin). Rounded down.
 */
export function commissionOnGoods(input: {
  sellerGoodsInrMinor: number;
  commissionBps: number;
  /** 0..1 — fraction of the goods subtotal the discount removed. */
  discountShare?: number;
}): number {
  const share = Math.min(1, Math.max(0, input.discountShare ?? 0));
  const base = input.sellerGoodsInrMinor * (1 - share);
  return Math.max(0, Math.floor((base * input.commissionBps) / BPS));
}
