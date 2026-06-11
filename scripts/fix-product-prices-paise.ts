#!/usr/bin/env tsx
/**
 * One-off: convert rupees → paise on all already-published products that
 * were created before the listing-publish / listing-generate price-unit
 * fix shipped. The DB column `products.base_price_inr` is paise per
 * convention (lib/seller/metrics.ts), but the seller form + AI gen were
 * persisting rupees without ×100, so a seller entering ₹2050 stored 2050
 * which the buyer-side renderer (fromMinor: true) divided by 100 and
 * showed as ₹20.50.
 *
 * Seeded products (status='archived' from the production-cleanup pass)
 * already had paise stored correctly via scripts/seed-phase2.ts — skip
 * them.
 *
 * Run:
 *   $env:DIRECT_URL = "<prod-pooler-session-url>"
 *   npx tsx scripts/fix-product-prices-paise.ts
 *   Remove-Item Env:\DIRECT_URL
 *
 * Safe to re-run only ONCE — multiplies by 100 unconditionally on every
 * non-archived row. Running twice would inflate prices 100× a second time.
 * The script aborts loudly if it sees rows whose basePriceInr is already
 * large enough to look like paise (>= ₹10,000 worth, i.e. 1_000_000) so a
 * second run doesn't silently break a fresh listing.
 */

import { and, eq, ne } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { products } from "@/lib/db/schema";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL or DATABASE_URL is required.");
  process.exit(1);
}

const client = postgres(url, { prepare: false, max: 1 });
const db = drizzle(client);

async function main() {
  const candidates = await db
    .select({ id: products.id, slug: products.slug, basePriceInr: products.basePriceInr })
    .from(products)
    .where(ne(products.status, "archived"));

  console.log(`\nFound ${candidates.length} non-archived products.`);

  const alreadyLooksLikePaise = candidates.filter(
    (p) => p.basePriceInr !== null && p.basePriceInr >= 1_000_000,
  );
  if (alreadyLooksLikePaise.length > 0) {
    console.error(
      `\n${alreadyLooksLikePaise.length} product(s) already have basePriceInr >= ₹10,000 worth of paise.`,
    );
    console.error("This script may have already run. Aborting to avoid double conversion.\n");
    for (const p of alreadyLooksLikePaise) {
      console.error(`  ${p.slug ?? p.id}: ${p.basePriceInr}`);
    }
    await client.end();
    process.exit(1);
  }

  let updated = 0;
  for (const p of candidates) {
    if (p.basePriceInr === null || p.basePriceInr === 0) continue;
    const next = p.basePriceInr * 100;
    await db
      .update(products)
      .set({ basePriceInr: next })
      .where(and(eq(products.id, p.id), ne(products.status, "archived")));
    console.log(`  ${p.slug ?? p.id}: ${p.basePriceInr} → ${next}`);
    updated++;
  }

  console.log(`\nUpdated ${updated} products.`);
  await client.end();
}

main().catch((err) => {
  console.error("Fix failed:", err);
  process.exit(1);
});
