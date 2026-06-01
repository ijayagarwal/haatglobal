/**
 * Pure summary helpers for escrow release — kept free of DB / env
 * imports so the cron + payout tests can pull this directly without
 * dragging Drizzle + @/lib/env into jsdom (CLAUDE.md HARD RULE).
 */

/**
 * Group released amounts by currency. Used both for the release
 * cron's log line and for the payout job (P4.C021-025) which converts
 * each currency bucket to INR at current FX before crediting sellers.
 */
export function summariseTotalsByCurrency(
  rows: Array<{ amountMinor: number; currency: string }>,
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const r of rows) {
    totals[r.currency] = (totals[r.currency] ?? 0) + r.amountMinor;
  }
  return totals;
}
