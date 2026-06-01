/**
 * Pure helpers for the payout batch job. Lives in its own module so
 * the cron + test code can exercise the math without dragging Drizzle
 * + env into the test runtime (CLAUDE.md HARD RULE).
 *
 * Two things happen here:
 *   • foreignMinorToInrMinor — inverse of the buyer-facing FX (which
 *     goes INR → foreign); we need foreign → INR for seller payouts.
 *   • groupHoldsByCurrency — turn a flat list of escrow holds into a
 *     per-currency breakdown the payout row + the FIRC PDF read from.
 */

import type { Currency, FxRateSnapshot } from "@/lib/fx/types";

/**
 * Convert a foreign-currency minor-unit amount back to INR minor units
 * (paise) using the snapshot's rates. The snapshot stores
 * "foreignMinor per 1 INR minor" rates; inverting gives "INR per 1
 * foreignMinor".
 *
 * Rounded to the nearest paisa — fractional paise don't exist at the
 * payout boundary.
 */
export function foreignMinorToInrMinor(
  amountForeignMinor: number,
  from: Currency,
  snapshot: FxRateSnapshot,
): number {
  if (from === "INR") return amountForeignMinor;
  const rate = snapshot.ratesPerInrMinor[from];
  if (rate === undefined) {
    throw new Error(`Unsupported FX source currency for payout: ${from}`);
  }
  if (rate === 0) {
    throw new Error(`FX rate for ${from} is zero — payout conversion impossible.`);
  }
  return Math.round(amountForeignMinor / rate);
}

/**
 * Group a flat list of escrow holds into per-currency totals. The
 * structure mirrors what the payout row's sourceBreakdown stores +
 * what the FIRC PDF needs.
 */
export type HoldForBatching = {
  id: string;
  amountMinor: number;
  currency: string;
};

export type PerCurrencyTotal = {
  currency: string;
  amountMinor: number;
  holdIds: string[];
};

export function groupHoldsByCurrency(holds: HoldForBatching[]): PerCurrencyTotal[] {
  const map = new Map<string, PerCurrencyTotal>();
  for (const hold of holds) {
    const existing = map.get(hold.currency);
    if (existing) {
      existing.amountMinor += hold.amountMinor;
      existing.holdIds.push(hold.id);
    } else {
      map.set(hold.currency, {
        currency: hold.currency,
        amountMinor: hold.amountMinor,
        holdIds: [hold.id],
      });
    }
  }
  // Deterministic order for tests + reproducible FIRC layout.
  return Array.from(map.values()).sort((a, b) => a.currency.localeCompare(b.currency));
}
