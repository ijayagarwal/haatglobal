/**
 * set-category-images — point each category's heroImage at a committed
 * image file, so the /c grid + homepage portals show real photography
 * instead of the tinted monogram fallback.
 *
 * Workflow (no image AI, no uploads — just files in the repo):
 *   1. Drop image files into `public/categories/`, named by category slug:
 *        public/categories/handwoven-textiles.webp
 *        public/categories/heritage-home.jpg
 *        ... (webp / jpg / jpeg / png all accepted)
 *   2. Run this script against the DB. It scans that folder and sets
 *      categories.heroImage = "/categories/<file>" for every slug that has
 *      a matching file. Categories without a file are left untouched
 *      (they keep the monogram fallback).
 *
 * Run with prod creds in DIRECT_URL (same as a migration):
 *   $env:DIRECT_URL = "<prod-pooler-session-url>"
 *   npx tsx scripts/set-category-images.ts
 *   Remove-Item Env:\DIRECT_URL
 *
 * Local public files need no next/image remote config, so once a file is
 * committed + this script has run, the photo renders everywhere.
 */

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { categories } from "@/lib/db/schema";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL or DATABASE_URL is required.");
  process.exit(1);
}

const EXTS = ["webp", "jpg", "jpeg", "png"] as const;
const DIR = join(process.cwd(), "public", "categories");

async function main() {
  if (!existsSync(DIR)) {
    console.error(`No ${DIR} folder. Create it and drop category images named by slug.`);
    process.exit(1);
  }

  const files = readdirSync(DIR);
  const sql = postgres(url as string, { prepare: false });
  const db = drizzle(sql);

  const rows = await db
    .select({ id: categories.id, slug: categories.slug, heroImage: categories.heroImage })
    .from(categories);

  let updated = 0;
  let skipped = 0;
  for (const cat of rows) {
    const match = EXTS.map((ext) => `${cat.slug}.${ext}`).find((name) => files.includes(name));
    if (!match) {
      skipped += 1;
      console.log(`· ${cat.slug} — no image file, left as-is`);
      continue;
    }
    const heroImage = `/categories/${match}`;
    if (cat.heroImage === heroImage) {
      console.log(`= ${cat.slug} — already set`);
      continue;
    }
    await db.update(categories).set({ heroImage }).where(eq(categories.id, cat.id));
    updated += 1;
    console.log(`✓ ${cat.slug} → ${heroImage}`);
  }

  console.log(`\nDone. ${updated} updated, ${skipped} without a file.`);
  await sql.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
