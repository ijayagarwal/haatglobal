/**
 * Pure price-drop helpers — Plan P5.C067, P5.C070.
 *
 * Two rules pinned here:
 *   • detectsPriceDrop — true only when both old + new are defined
 *     numbers AND new < old. First-publish (old=null) is not a drop.
 *   • formatInrPaiseToInr — render paise as Indian-grouped INR
 *     (₹1,23,456). The PriceDropAlert email shows this value
 *     prominently; the format is the buyer's mental model.
 */

export function detectsPriceDrop(
  oldPriceInrPaise: number | null | undefined,
  newPriceInrPaise: number | null | undefined,
): boolean {
  if (oldPriceInrPaise == null || newPriceInrPaise == null) return false;
  if (!Number.isFinite(oldPriceInrPaise) || !Number.isFinite(newPriceInrPaise)) return false;
  if (oldPriceInrPaise <= 0 || newPriceInrPaise <= 0) return false;
  return newPriceInrPaise < oldPriceInrPaise;
}

/**
 * Render paise as Indian-grouped INR. ₹4,800 not ₹4800, ₹1,23,456
 * not ₹123,456. Build Spec §17.3 i18n format rule.
 */
export function formatInrPaiseToInr(paise: number): string {
  const inr = Math.round(paise / 100);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(inr);
}
