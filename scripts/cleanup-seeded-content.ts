#!/usr/bin/env tsx
/**
 * One-off cleanup: drop all seeded content from the public surface
 * so the live site doesn't show placeholder photos. Real sellers'
 * listings surface as `status='published'` going forward; real
 * collections + seller stories re-publish as the founder uploads
 * real hero / portrait images.
 *
 * Run with prod creds in DIRECT_URL env:
 *   $env:DIRECT_URL = "<prod-pooler-session-url>"
 *   npx tsx scripts/cleanup-seeded-content.ts
 *   Remove-Item Env:\DIRECT_URL
 */

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { collections, products, sellers } from "@/lib/db/schema";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL or DATABASE_URL is required.");
  process.exit(1);
}

const client = postgres(url, { prepare: false, max: 1 });
const db = drizzle(client);

async function main() {
  console.log("Connecting to production DB…");

  const archivedProducts = await db
    .update(products)
    .set({ status: "archived" })
    .where(eq(products.status, "published"))
    .returning({ id: products.id });

  const unpublishedCollections = await db
    .update(collections)
    .set({ publishedAt: null, isFeatured: false })
    .returning({ id: collections.id });

  const hiddenStories = await db
    .update(sellers)
    .set({ storyPublished: false })
    .where(eq(sellers.storyPublished, true))
    .returning({ id: sellers.id });

  console.log(`\nCleanup complete:`);
  console.log(`  - ${archivedProducts.length} products archived (status -> archived)`);
  console.log(`  - ${unpublishedCollections.length} collections unpublished (publishedAt -> null)`);
  console.log(`  - ${hiddenStories.length} seller stories hidden (storyPublished -> false)`);
  console.log(`\nThe live site now shows the empty/static brand frame. As real`);
  console.log(`sellers join + publish, their content surfaces normally.`);

  await client.end();
}

main().catch((err) => {
  console.error("Cleanup failed:", err);
  process.exit(1);
});
