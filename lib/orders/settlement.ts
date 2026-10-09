/**
 * Order settlement — pure. Who is owed what for one seller's bundle, fixed
 * in INR at the moment the order is placed.
 *
 * The model (BUSINESS-DECISIONS §1):
 *
 *   buyer pays     list price × qty  (+ any reseller margin)
 *                  + shipping + import duty + destination tax
 *                  − any discount code
 *   seller is paid seller price × qty — exactly what they asked —
 *                  + shipping, duty and tax collected for their bundle while
 *                    sellers book their own (DDP) couriers
 *   reseller gets  their margin × qty (if bought through a resale link)
 *   ambassador     a commission on the seller price (lib/pricing/markup.ts)
 *   haat keeps     the rest of its margin, and funds any discount from it
 *
 * Discounts never reduce a seller's payout: a discount code is haat's offer
 * to the buyer, paid out of haat's margin. Likewise a reseller's margin is
 * collected from the buyer on top of the list price and passed straight on.
 *
 * Everything is integer paise; nothing here rounds except where stated.
 */

export type SettlementLineInput = {
  qty: number;
  /** Buyer list price per unit (seller price + haat margin), INR paise.
   *  Excludes any reseller margin. */
  listUnitInrMinor: number;
  /** Seller's own price per unit, INR paise. */
  sellerUnitInrMinor: number;
  /** Reseller margin per unit, INR paise — 0 unless bought via a resale link. */
  resaleMarginUnitInrMinor?: number;
};

export type BundleSettlement = {
  /** Σ seller price × qty — the seller's earnings for the goods. */
  goodsSellerInrMinor: number;
  /** Σ list price × qty — goods value at haat's list price. */
  goodsListInrMinor: number;
  /** Σ reseller margin × qty — owed to the reseller, not haat. */
  resaleMarginInrMinor: number;
  shippingInrMinor: number;
  dutyInrMinor: number;
  taxInrMinor: number;
  /** What the seller is owed for this bundle. */
  sellerPayoutInrMinor: number;
  /** haat's gross margin on the goods, before discounts and commissions. */
  platformMarginInrMinor: number;
};

export function settleBundle(input: {
  lines: SettlementLineInput[];
  shippingInrMinor: number;
  dutyInrMinor: number;
  taxInrMinor: number;
  /** Pay shipping/duty/tax through to the seller (they book the courier). */
  passThroughLogistics: boolean;
}): BundleSettlement {
  let goodsSeller = 0;
  let goodsList = 0;
  let resaleMargin = 0;
  for (const l of input.lines) {
    const qty = Math.max(0, Math.floor(l.qty));
    goodsSeller += Math.max(0, l.sellerUnitInrMinor) * qty;
    goodsList += Math.max(0, l.listUnitInrMinor) * qty;
    resaleMargin += Math.max(0, l.resaleMarginUnitInrMinor ?? 0) * qty;
  }
  const logistics = input.shippingInrMinor + input.dutyInrMinor + input.taxInrMinor;
  return {
    goodsSellerInrMinor: goodsSeller,
    goodsListInrMinor: goodsList,
    resaleMarginInrMinor: resaleMargin,
    shippingInrMinor: input.shippingInrMinor,
    dutyInrMinor: input.dutyInrMinor,
    taxInrMinor: input.taxInrMinor,
    sellerPayoutInrMinor: goodsSeller + (input.passThroughLogistics ? logistics : 0),
    platformMarginInrMinor: goodsList - goodsSeller,
  };
}

/**
 * Fraction of the goods subtotal a discount removed, 0..1. Both figures in
 * the same (buyer) currency. Used to scale commissions so an ambassador
 * earns on what the buyer actually paid for, not on the sticker price.
 */
export function discountShareOf(discountMinor: number, subtotalMinor: number): number {
  if (subtotalMinor <= 0 || discountMinor <= 0) return 0;
  return Math.min(1, discountMinor / subtotalMinor);
}
