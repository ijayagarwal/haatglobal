import "server-only";

/**
 * `nextOrderNumber()` — pulls the next value from the Postgres sequence
 * `haat_order_seq` and runs it through the pure formatter.
 *
 * Format: `HAT-{YYYY}-{6-digit zero-padded sequence}` — e.g. `HAT-2026-001247`.
 * The 6-digit window gives us ~1M orders per year before it'd ever overflow,
 * comfortable beyond MVP. The sequence (migration 0008) is the atomic part
 * so two concurrent checkouts can't collide.
 *
 * Format + its tests live in `order-number-format.ts` so they don't drag
 * the DB stack into the test runner.
 */

import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { formatOrderNumber, ORDER_NUMBER_PAD, ORDER_NUMBER_PREFIX } from "./order-number-format";

export { formatOrderNumber, ORDER_NUMBER_PAD, ORDER_NUMBER_PREFIX };

/** Pulls the next value from the Postgres sequence + formats it. */
export async function nextOrderNumber(now: Date = new Date()): Promise<string> {
  const result = await db.execute<{ nextval: string | number }>(
    sql`SELECT nextval('haat_order_seq') AS nextval`,
  );
  // `nextval` returns bigint; postgres-js may surface as number OR string
  // depending on driver config. Coerce to integer either way.
  const rawRow = (result as unknown as Array<{ nextval: string | number }>)[0];
  if (!rawRow) throw new Error("haat_order_seq returned no row");
  const seq =
    typeof rawRow.nextval === "string" ? Number.parseInt(rawRow.nextval, 10) : rawRow.nextval;
  if (!Number.isFinite(seq))
    throw new Error(`haat_order_seq returned non-finite: ${rawRow.nextval}`);
  return formatOrderNumber(now.getUTCFullYear(), seq);
}
