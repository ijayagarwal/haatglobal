/**
 * Phase 3 collections seed (P3.C083).
 *
 * Three starter India Collections, hand-curated against the Phase-2 seeded
 * catalogue (3 sellers / 12 products):
 *
 *   • "GI Treasures" — every GI-certified piece, system-curated, featured.
 *     Drives the homepage hero until an editor picks a different feature
 *     via the Phase-6 CMS-lite admin (P6.C016-020).
 *   • "Diwali Edit" — pieces that suit Diwali gifting.
 *   • "Wedding Trousseau" — silks + jewellery + heritage home.
 *
 *   npm run db:seed:collections
 *
 * Idempotent — re-runnable. Keyed by slug; updates copy + the product list
 * in place rather than duplicating. Requires the Phase-2 seed to have run
 * first (uses product slugs to look up product IDs).
 */

import { config } from "dotenv";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { collectionProducts, collections, products } from "../lib/db/schema";

config({ path: ".env.local" });

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) throw new Error("DIRECT_URL or DATABASE_URL must be set in .env.local");

type SeedCollection = {
  slug: string;
  nameEn: string;
  kicker: string;
  introEn: string;
  /** First hero image path is picked from product photos; tint backs the cover. */
  heroOverlayTint: string;
  isFeatured: boolean;
  position: number;
  /** Product slugs in display order. Missing slugs are skipped + logged. */
  productSlugs: string[];
};

const COLLECTIONS: SeedCollection[] = [
  {
    slug: "gi-treasures",
    nameEn: "GI Treasures",
    kicker: "Geographically protected",
    introEn:
      "A GI tag is the Indian government's word that a piece comes from where it claims to. Banaras silks woven on Banaras looms. Malabar pepper from Wayanad. Blue pottery from Jaipur kilns. Every piece in this collection carries the brass mark — not a marketing badge, a legal one.",
    heroOverlayTint: "var(--color-amber-l)",
    isFeatured: true,
    position: 1,
    productSlugs: [
      "handwoven-banarasi-silk-shawl-madder-red-ground",
      "hand-thrown-blue-pottery-vase-cobalt-floral",
      "malabar-black-pepper-single-estate-250-g",
      "banarasi-silk-dupatta-cream-on-indigo",
      "blue-pottery-dinner-plate-set-of-four",
      "hand-loomed-silk-stole-brass-weave",
      "blue-pottery-serving-bowl-large",
    ],
  },
  {
    slug: "diwali-edit",
    nameEn: "Diwali Edit",
    kicker: "For the festival of lights",
    introEn:
      "Diwali gifts that earn shelf life. Brass-lit blue pottery, a pair of tea lights that double as everyday objects, a hand-tempered mustard pickle for the post-puja meal. Small enough to tuck into a thali, considered enough to remember.",
    heroOverlayTint: "var(--color-clay-l)",
    isFeatured: false,
    position: 2,
    productSlugs: [
      "blue-pottery-tea-light-holders-pair",
      "hand-thrown-blue-pottery-vase-cobalt-floral",
      "hand-tempered-mustard-pickle-200-g",
      "idukki-green-cardamom-pods-100-g",
      "cold-pressed-coconut-oil-500-ml",
      "blue-pottery-dinner-plate-set-of-four",
    ],
  },
  {
    slug: "wedding-trousseau",
    nameEn: "Wedding Trousseau",
    kicker: "Pieces for the long table",
    introEn:
      "What you bring to a new home. A Banarasi shawl that arrives in a cedar box. A serving bowl heavy enough for guests. A silk scarf for the in-between season. Items that live with you, not in the wedding photos.",
    heroOverlayTint: "var(--color-indigo-l)",
    isFeatured: false,
    position: 3,
    productSlugs: [
      "handwoven-banarasi-silk-shawl-madder-red-ground",
      "banarasi-silk-dupatta-cream-on-indigo",
      "blue-pottery-serving-bowl-large",
      "blue-pottery-dinner-plate-set-of-four",
      "banarasi-silk-scarf-midnight-blue",
      "hand-loomed-silk-stole-brass-weave",
    ],
  },
];

async function main() {
  const client = postgres(url as string, { max: 1, prepare: false });
  const db = drizzle(client);

  console.log(`→ Phase 3 collections seed — ${COLLECTIONS.length} collections`);

  // Look up every referenced product id in one shot.
  const allSlugs = Array.from(new Set(COLLECTIONS.flatMap((c) => c.productSlugs)));
  const productRows = await db
    .select({ id: products.id, slug: products.slug })
    .from(products)
    .where(inArray(products.slug, allSlugs));
  const idBySlug = new Map<string, string>();
  for (const row of productRows) {
    if (row.slug) idBySlug.set(row.slug, row.id);
  }

  for (const c of COLLECTIONS) {
    console.log(`\n→ ${c.nameEn} (${c.slug})`);

    // Use the first product's primary photo as the hero image, when present.
    const firstId = c.productSlugs.map((s) => idBySlug.get(s)).find((id): id is string => !!id);
    const heroImageUrl = firstId ? await firstPhotoUrlOf(db, firstId) : null;

    const [existing] = await db
      .select({ id: collections.id })
      .from(collections)
      .where(eq(collections.slug, c.slug))
      .limit(1);

    let collectionId: string;
    if (existing) {
      collectionId = existing.id;
      await db
        .update(collections)
        .set({
          nameEn: c.nameEn,
          kicker: c.kicker,
          introEn: c.introEn,
          heroImageUrl,
          heroOverlayTint: c.heroOverlayTint,
          position: c.position,
          isFeatured: c.isFeatured,
          publishedAt: new Date(),
        })
        .where(eq(collections.id, collectionId));
    } else {
      const [created] = await db
        .insert(collections)
        .values({
          slug: c.slug,
          nameEn: c.nameEn,
          kicker: c.kicker,
          introEn: c.introEn,
          heroImageUrl,
          heroOverlayTint: c.heroOverlayTint,
          position: c.position,
          isFeatured: c.isFeatured,
          publishedAt: new Date(),
        })
        .returning({ id: collections.id });
      collectionId = created.id;
    }

    // Replace the collection's product list — simplest semantics for an
    // idempotent re-run.
    await db.delete(collectionProducts).where(eq(collectionProducts.collectionId, collectionId));
    const rows = c.productSlugs
      .map((slug, idx) => {
        const productId = idBySlug.get(slug);
        if (!productId) {
          console.warn(`    ⚠ product slug not found, skipping: ${slug}`);
          return null;
        }
        return { collectionId, productId, position: idx };
      })
      .filter(
        (r): r is { collectionId: string; productId: string; position: number } => r !== null,
      );
    if (rows.length > 0) {
      await db.insert(collectionProducts).values(rows);
      console.log(`    ✓ ${rows.length} products linked`);
    } else {
      console.log("    ⚠ no products linked");
    }
  }

  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(collections)) as Array<{
    n: number;
  }>;
  console.log(`\n✓ done — ${n} collections now in DB.`);

  await client.end();
}

async function firstPhotoUrlOf(
  db: ReturnType<typeof drizzle>,
  productId: string,
): Promise<string | null> {
  const rows = await db.execute<{ url: string | null }>(
    sql`
      SELECT url FROM product_media
      WHERE product_id = ${productId} AND is_primary = true
      LIMIT 1
    `,
  );
  const list = rows as unknown as Array<{ url: string | null }>;
  return list[0]?.url ?? null;
}

main().catch((err) => {
  console.error("✗ seed failed:", err);
  process.exit(1);
});
