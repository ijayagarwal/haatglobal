#!/usr/bin/env tsx
/**
 * One-off: re-publish the GI Treasures collection so its public URL
 * resolves (footer + nav reference it). Other collections stay hidden
 * until the founder uploads real hero images, but GI Treasures is a
 * category-level concept that makes sense as a static editorial page
 * even with no products in it yet — the page handles an empty product
 * list gracefully.
 *
 * Run:
 *   $env:DIRECT_URL = "<prod-pooler-session-url>"
 *   npx tsx scripts/republish-gi-treasures.ts
 *   Remove-Item Env:\DIRECT_URL
 */

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { collections } from "@/lib/db/schema";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL or DATABASE_URL is required.");
  process.exit(1);
}

const client = postgres(url, { prepare: false, max: 1 });
const db = drizzle(client);

async function main() {
  const updated = await db
    .update(collections)
    .set({ publishedAt: new Date() })
    .where(eq(collections.slug, "gi-treasures"))
    .returning({ id: collections.id, slug: collections.slug });

  if (updated.length === 0) {
    console.log("No collection with slug 'gi-treasures' found in DB.");
  } else {
    console.log(`Republished: ${updated[0].slug} (id: ${updated[0].id})`);
  }

  await client.end();
}

main().catch((err) => {
  console.error("Republish failed:", err);
  process.exit(1);
});
