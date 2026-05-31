/**
 * Pure order-number formatter — no DB, no `server-only`.
 *
 * Split from `order-number.ts` so the formatter can be unit-tested without
 * dragging the Drizzle client + the server-only guard into the test runner.
 * `order-number.ts` re-exports these so callers only have to import one
 * module.
 */

export const ORDER_NUMBER_PAD = 6;
export const ORDER_NUMBER_PREFIX = "HAT";

export function formatOrderNumber(year: number, seq: number): string {
  if (!Number.isInteger(seq) || seq < 0) {
    throw new Error(`order number sequence must be a non-negative integer (got ${seq})`);
  }
  return `${ORDER_NUMBER_PREFIX}-${year}-${String(seq).padStart(ORDER_NUMBER_PAD, "0")}`;
}
