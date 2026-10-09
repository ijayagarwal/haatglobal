import "server-only";

/**
 * Catalogue repricer — keeps every buyer list price equal to
 * listPriceFromSellerPrice(seller price, current margin).
 *
 * Runs (a) when an admin changes the margin, and (b) in the daily job as a
 * consistency pass, so a row written by an older deploy (only a base price,
 * no seller price) is converted within a day. Both statements are idempotent
 * and touch only rows whose price would actually change.
 *
 * The SQL is the exact twin of lib/pricing/markup.ts → listPriceFromSellerPrice:
 *   ceil(seller_paise × (10000 + bps) / 1_000_000) × 100
 * computed in numeric, so JS and Postgres agree to the paisa.
 */

import { sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { log } from "@/lib/log";

export type RepriceSummary = {
  productsAdopted: number;
  productsRepriced: number;
  variantsAdopted: number;
  variantsRepriced: number;
};

function rowCount(result: unknown): number {
  if (Array.isArray(result)) return result.length;
  const count = (result as { count?: number } | null)?.count;
  return typeof count === "number" ? count : 0;
}

export async function repriceCatalogue(markupBps: number): Promise<RepriceSummary> {
  const factor = 10_000 + Math.max(0, Math.round(markupBps));

  return db.transaction(async (tx) => {
    // 1. Rows that only carry a base price: that base price is the price the
    //    seller typed, so it becomes their seller price.
    const productsAdopted = await tx.execute(sql`
      UPDATE products
         SET seller_price_inr = base_price_inr
       WHERE seller_price_inr IS NULL AND base_price_inr IS NOT NULL
      RETURNING id`);
    const variantsAdopted = await tx.execute(sql`
      UPDATE product_variants
         SET seller_price_delta_inr = price_delta_inr
       WHERE seller_price_delta_inr IS NULL AND price_delta_inr IS NOT NULL
      RETURNING id`);

    // 2. Every list price := seller price × (1 + margin), rounded up to the
    //    rupee — only where it differs, so a no-op run writes nothing.
    const productsRepriced = await tx.execute(sql`
      UPDATE products
         SET base_price_inr = ceil((seller_price_inr::numeric * ${factor}) / 1000000) * 100
       WHERE seller_price_inr IS NOT NULL
         AND base_price_inr IS DISTINCT FROM ceil((seller_price_inr::numeric * ${factor}) / 1000000) * 100
      RETURNING id`);
    const variantsRepriced = await tx.execute(sql`
      UPDATE product_variants
         SET price_delta_inr = ceil((seller_price_delta_inr::numeric * ${factor}) / 1000000) * 100
       WHERE seller_price_delta_inr IS NOT NULL
         AND price_delta_inr IS DISTINCT FROM ceil((seller_price_delta_inr::numeric * ${factor}) / 1000000) * 100
      RETURNING id`);

    const summary = {
      productsAdopted: rowCount(productsAdopted),
      productsRepriced: rowCount(productsRepriced),
      variantsAdopted: rowCount(variantsAdopted),
      variantsRepriced: rowCount(variantsRepriced),
    };
    if (summary.productsRepriced + summary.variantsRepriced + summary.productsAdopted > 0) {
      log.info({ markupBps, ...summary }, "catalogue repriced");
    }
    return summary;
  });
}
