/**
 * FX arbitrage buffer — Plan P4.C068, Build Spec §8.2.
 *
 * The buyer pays in their currency; the seller settles in INR at a
 * later FX snapshot (after escrow release, on payout). Between order
 * time and payout time the rate moves — usually a few basis points,
 * occasionally more in turbulent markets.
 *
 * Without a buffer, haat eats every adverse swing or the seller does;
 * either is dishonest. The Build Spec calls for ≤5% absorbed by the
 * platform via a transparent buffer in the landed-cost quote. This
 * module is that buffer.
 *
 * Default: 200 bps (2%) — typical commercial PSP rate-lock margin.
 * Env-overridable via FX_BUFFER_BPS (validated by lib/env.ts), capped
 * at 500 bps so we never exceed the spec's 5% promise.
 *
 * Application: applied at landed-cost computation time AFTER FX
 * conversion + BEFORE the buyer sees the total. The breakdown line
 * stays implicit — surfacing "FX buffer ₹4" doesn't help the buyer
 * decide, and Wise / Stripe / Razorpay all bake spread into their
 * displayed rates the same way.
 */

export const FX_BUFFER_MIN_BPS = 0;
export const FX_BUFFER_MAX_BPS = 500; // spec §8.2: ≤5%
export const FX_BUFFER_DEFAULT_BPS = 200; // 2%
const BPS_DENOMINATOR = 10_000;

/**
 * Apply the FX buffer to an amount in buyer-currency minor units.
 * Rounded UP (ceiling) because the buyer paying ₹0.01 too much never
 * causes a wedge; the seller getting ₹0.01 too little does.
 */
export function applyFxBuffer(amountMinor: number, bps: number = FX_BUFFER_DEFAULT_BPS): number {
  const clamped = clampBps(bps);
  if (clamped === 0) return amountMinor;
  // amountMinor * (1 + bps / 10000), rounded UP to the next minor unit
  return Math.ceil(amountMinor + (amountMinor * clamped) / BPS_DENOMINATOR);
}

/**
 * The buffer amount alone (delta added by applyFxBuffer). Useful for
 * audit / reporting; not surfaced to the buyer.
 */
export function fxBufferDelta(amountMinor: number, bps: number = FX_BUFFER_DEFAULT_BPS): number {
  return applyFxBuffer(amountMinor, bps) - amountMinor;
}

export function clampBps(bps: number): number {
  if (!Number.isFinite(bps)) return FX_BUFFER_DEFAULT_BPS;
  if (bps < FX_BUFFER_MIN_BPS) return FX_BUFFER_MIN_BPS;
  if (bps > FX_BUFFER_MAX_BPS) return FX_BUFFER_MAX_BPS;
  return Math.floor(bps);
}
