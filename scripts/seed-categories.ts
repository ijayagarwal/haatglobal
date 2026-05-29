/**
 * Seed the 12 primary categories (Spec §7.1 Step 2).
 *
 * Idempotent — re-runnable. Upserts by `slug`, so editing copy + re-running
 * updates the row without duplicating. Run with: `npm run db:seed:categories`.
 *
 * Slugs are sacred: they appear in /c/{slug} URLs and are used by
 * `categoryPrimary` on the sellers row. If a slug ever has to change,
 * follow it with a redirect + sellers backfill.
 */

import { config } from "dotenv";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { categories } from "../lib/db/schema/categories";

config({ path: ".env.local" });

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  throw new Error("DIRECT_URL or DATABASE_URL must be set in .env.local");
}

const PRIMARY_CATEGORIES = [
  {
    slug: "handwoven-textiles",
    nameEn: "Handwoven Textiles",
    descriptionEn: "Silks of Banaras, cottons of Bhagalpur, weaves with names.",
    iconName: "Folded",
    position: 1,
  },
  {
    slug: "heritage-home",
    nameEn: "Heritage Home",
    descriptionEn: "Blue pottery, brassware, block-printed linens.",
    iconName: "House",
    position: 2,
  },
  {
    slug: "spice-flavour",
    nameEn: "Spice & Flavour",
    descriptionEn: "Single-origin spice, slow-pressed oils, hand-tempered pickles.",
    iconName: "Pepper",
    position: 3,
  },
  {
    slug: "jewellery",
    nameEn: "Jewellery",
    descriptionEn: "Kundan, meenakari, temple silver, tribal craft.",
    iconName: "Diamond",
    position: 4,
  },
  {
    slug: "apparel",
    nameEn: "Apparel",
    descriptionEn: "Handloom kurtas, sarees, designer craft.",
    iconName: "TShirt",
    position: 5,
  },
  {
    slug: "art-craft",
    nameEn: "Art & Craft",
    descriptionEn: "Madhubani, Pattachitra, miniatures, traditional painting.",
    iconName: "PaintBrush",
    position: 6,
  },
  {
    slug: "wellness",
    nameEn: "Wellness",
    descriptionEn: "Ayurveda, natural skincare, herbal essentials.",
    iconName: "Leaf",
    position: 7,
  },
  {
    slug: "tea-coffee",
    nameEn: "Tea & Coffee",
    descriptionEn: "Darjeeling, Nilgiri, single-estate, hand-rolled.",
    iconName: "Coffee",
    position: 8,
  },
  {
    slug: "leather-bags",
    nameEn: "Leather & Bags",
    descriptionEn: "Tanned in Kanpur, woven in Kutch, finished by hand.",
    iconName: "Handbag",
    position: 9,
  },
  {
    slug: "wood-stone",
    nameEn: "Wood & Stone",
    descriptionEn: "Sheesham carving, marble inlay, stone craft.",
    iconName: "TreeEvergreen",
    position: 10,
  },
  {
    slug: "metal-ware",
    nameEn: "Metalware",
    descriptionEn: "Bell metal, Dhokra, copper for the kitchen and shrine.",
    iconName: "Drop",
    position: 11,
  },
  {
    slug: "paper-stationery",
    nameEn: "Paper & Stationery",
    descriptionEn: "Handmade paper, leather-bound journals, hand-set type.",
    iconName: "Notebook",
    position: 12,
  },
] as const;

async function main() {
  const client = postgres(url as string, { max: 1, prepare: false });
  const db = drizzle(client);

  console.log(`→ seeding ${PRIMARY_CATEGORIES.length} primary categories...`);

  for (const c of PRIMARY_CATEGORIES) {
    await db
      .insert(categories)
      .values({
        slug: c.slug,
        nameEn: c.nameEn,
        descriptionEn: c.descriptionEn,
        iconName: c.iconName,
        position: c.position,
        active: true,
      })
      .onConflictDoUpdate({
        target: categories.slug,
        set: {
          nameEn: c.nameEn,
          descriptionEn: c.descriptionEn,
          iconName: c.iconName,
          position: c.position,
          updatedAt: sql`now()`,
        },
      });
    console.log(`  ✓ ${c.slug}`);
  }

  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(categories)
    .where(eq(categories.active, true));
  console.log(`✓ done. ${n} active categories now in DB.`);

  await client.end();
}

main().catch((err) => {
  console.error("✗ seed failed:", err);
  process.exit(1);
});
