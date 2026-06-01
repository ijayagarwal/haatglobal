/**
 * GST Tax-Collected-at-Source — Plan P4.C076, Build Spec §16.2.
 *
 * 1% TCS on the net taxable supply value, per §52 of the CGST Act
 * + Notification 52/2018. The marketplace operator collects, files
 * GSTR-8 by the 10th of the following month, and remits to GoI.
 *
 * Pure module so unit tests pin the math without dragging Drizzle
 * + env into jsdom. The orchestrator (lib/orders/tcs-write.ts)
 * persists rows; this just computes the slice.
 */

export const GST_TCS_BPS = 100; // 1.00%
const BPS_DENOMINATOR = 10_000;

/**
 * Compute TCS on a taxable INR-minor amount.
 *
 * Ceiling-rounded so we never under-collect vs the statutory rate
 * (a paisa over the buyer's bill is harmless; a paisa shy of GoI's
 * accrual is a return-filing headache).
 */
export function tcsMinor(taxableInrMinor: number, bps: number = GST_TCS_BPS): number {
  if (taxableInrMinor <= 0) return 0;
  const clamped = Math.max(0, Math.min(bps, 1_000)); // 10% hard cap;
  return Math.ceil((taxableInrMinor * clamped) / BPS_DENOMINATOR);
}

/**
 * Human-readable rate ("1.00%").
 */
export function tcsRateLabel(bps: number = GST_TCS_BPS): string {
  return `${(bps / 100).toFixed(2)}%`;
}
