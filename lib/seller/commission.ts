/**
 * Platform commission rate — Plan P4.C072. LEGACY.
 *
 * Since the seller-price model (lib/pricing/markup.ts) nothing is deducted
 * from a seller's price — haat's margin is added on top for buyers instead.
 * This 8% deduction now applies only to orders placed before that switch,
 * which settle under the terms they were sold on (lib/payouts/ledger-pure.ts
 * → LEGACY_COMMISSION_BPS). Kept as the pure math those settlements use.
 *
 * Original note: haat's take: a flat 800 bps (8%) of the seller-side INR
 * subtotal at MVP. Differential rates by tier are a Phase 5
 * incentive (BACKLOG); shipping passes through at cost.
 *
 * Commission is deducted at payout time — escrow holds carry the
 * gross amount; the payout cron computes commission via this module
 * + writes both gross + commission + net into the source breakdown.
 *
 * Pure module so unit tests pin the math + the seller dashboard
 * can show "you earned X, haat's fee was Y, net Z" without dragging
 * Drizzle into the jsdom test runtime.
 */

export const HAAT_COMMISSION_BPS = 800; // 8%
const BPS_DENOMINATOR = 10_000;

/**
 * Compute the platform commission slice of a seller-side INR amount.
 * Rounded UP to the next paise so haat never under-deducts vs the
 * stated rate. The seller's net is `gross - commission` so any
 * rounding savings flow to the buyer side via the escrow ledger
 * (consistent with the FX-buffer convention).
 */
export function commissionMinor(grossInrMinor: number, bps: number = HAAT_COMMISSION_BPS): number {
  if (grossInrMinor <= 0) return 0;
  const clamped = Math.max(0, Math.min(bps, 5_000)); // 50% hard cap; the spec stays well below
  return Math.ceil((grossInrMinor * clamped) / BPS_DENOMINATOR);
}

/**
 * The seller's net after commission.
 */
export function netInrMinor(grossInrMinor: number, bps: number = HAAT_COMMISSION_BPS): number {
  return grossInrMinor - commissionMinor(grossInrMinor, bps);
}

/**
 * Brand-friendly label ("haat fee · 8%").
 */
export function commissionRateLabel(bps: number = HAAT_COMMISSION_BPS): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}
