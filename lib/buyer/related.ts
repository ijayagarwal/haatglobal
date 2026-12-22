import "server-only";

/**
 * Related-products queries that feed the product detail page rails.
 *
 *   findMoreFromSeller — siblings from the same seller (P3.C018).
 *   findSimilarProducts — pgvector neighbours by search_embedding (P3.C019).
 *
 * Both return `ProductCardItem[]` directly so the caller hands them straight
 * to <ProductCard />. Primary photos are fetched in one batch (`IN (...)`)
 * regardless of source query, to keep the route under 300ms p95 even when
 * the catalogue grows.
 *
 * Why Drizzle + raw SQL for the similarity query? Drizzle doesn't (yet)
 * expose pgvector's `<->` as a first-class operator. Falling back to
 * `sql\`${col} <-> ${literal}::vector\`` is the same shape `lib/search/semantic.ts`
 * uses — keeps both call sites in lockstep.
 */

import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import type { ProductCardItem } from "@/components/buyer/product/ProductCard";
import { db } from "@/lib/db/client";
import { collectionProducts, productMedia, products, sellers, users } from "@/lib/db/schema";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { productPhotoPublicUrl } from "@/lib/storage/products";

type RawRow = {
  id: string;
  slug: string | null;
  titleEn: string;
  basePriceInr: number | null;
  giTagCertified: boolean;
  giTagRegion: string | null;
  exportReadinessScore: number | null;
  bulkOnly: boolean;
  sellerTier: "new" | "verified" | "trade";
  sellerName: string | null;
  sellerBusinessName: string | null;
  sellerCity: string | null;
  sellerState: string | null;
};

/**
 * Up to `limit` other published products from the same seller, newest first.
 * Excludes the current product. Returns an empty array if the seller hasn't
 * published anything else yet.
 */
export async function findMoreFromSeller(
  sellerId: string,
  excludeProductId: string,
  limit = 4,
): Promise<ProductCardItem[]> {
  const rows = await db
    .select(selection())
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(
      and(
        eq(products.sellerId, sellerId),
        eq(products.status, "published"),
        ne(products.id, excludeProductId),
      ),
    )
    .orderBy(desc(products.publishedAt))
    .limit(limit);

  return hydrate(rows);
}

/**
 * One page of a seller's published products, newest first — feeds the public
 * artisan story page's catalogue grid (/sellers/[slug]). Same shape as
 * findMoreFromSeller minus the exclusion. The story page pages through the
 * whole catalogue (`?page=N`), so pair this with countSellerProducts.
 * `products.id` breaks publishedAt ties so pages never overlap or skip.
 */
export async function findSellerProducts(
  sellerId: string,
  limit = 24,
  offset = 0,
): Promise<ProductCardItem[]> {
  const rows = await db
    .select(selection())
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(products.sellerId, sellerId), eq(products.status, "published")))
    .orderBy(desc(products.publishedAt), desc(products.id))
    .limit(limit)
    .offset(offset);

  return hydrate(rows);
}

/** How many published products a seller has — the story page's page count. */
export async function countSellerProducts(sellerId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(products)
    .where(and(eq(products.sellerId, sellerId), eq(products.status, "published")));
  return row?.n ?? 0;
}

/**
 * The first `limit` published pieces of a curated collection, in curator
 * order — the preview row under the featured edit on /collections.
 */
export async function findCollectionPieces(
  collectionId: string,
  limit = 4,
): Promise<ProductCardItem[]> {
  const rows = await db
    .select(selection())
    .from(collectionProducts)
    .innerJoin(products, eq(products.id, collectionProducts.productId))
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(collectionProducts.collectionId, collectionId), eq(products.status, "published")))
    .orderBy(asc(collectionProducts.position))
    .limit(limit);

  return hydrate(rows);
}

/**
 * The first `limit` GI-certified published pieces, in the same order the
 * GI Treasures page lists them (best export readiness first).
 */
export async function findGiTreasurePieces(limit = 4): Promise<ProductCardItem[]> {
  const rows = await db
    .select(selection())
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(products.status, "published"), eq(products.giTagCertified, true)))
    .orderBy(desc(products.exportReadinessScore), desc(products.publishedAt))
    .limit(limit);

  return hydrate(rows);
}

/**
 * Up to `limit` semantically similar published products to the source, by
 * pgvector Euclidean distance on `search_embedding`. Skips the source row
 * and any product whose embedding hasn't been written yet (drafts, or rows
 * from before the embedding job ran). Returns an empty array when the
 * source has no embedding — the page renders the section conditionally.
 */
export async function findSimilarProducts(
  productId: string,
  limit = 4,
): Promise<ProductCardItem[]> {
  const [source] = await db
    .select({ embedding: products.searchEmbedding })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  if (!source?.embedding) return [];
  const literal = `[${(source.embedding as number[]).join(",")}]`;

  const rows = await db
    .select(selection())
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(
      and(
        eq(products.status, "published"),
        ne(products.id, productId),
        isNotNull(products.searchEmbedding),
      ),
    )
    .orderBy(sql`${products.searchEmbedding} <-> ${literal}::vector`)
    .limit(limit);

  return hydrate(rows);
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

function selection() {
  return {
    id: products.id,
    slug: products.slug,
    titleEn: products.titleEn,
    basePriceInr: products.basePriceInr,
    giTagCertified: products.giTagCertified,
    giTagRegion: products.giTagRegion,
    bulkOnly: products.bulkOnly,
    exportReadinessScore: products.exportReadinessScore,
    sellerTier: sellers.tier,
    sellerName: users.name,
    sellerBusinessName: sellers.businessName,
    sellerCity: sellers.city,
    sellerState: sellers.state,
  };
}

/**
 * One extra query to fetch primary photos for the result set, then map raw
 * rows into the ProductCardItem shape the renderer wants.
 */
async function hydrate(rows: RawRow[]): Promise<ProductCardItem[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const mediaRows = await db
    .select({
      productId: productMedia.productId,
      storagePath: productMedia.storagePath,
      url: productMedia.url,
      alt: productMedia.alt,
    })
    .from(productMedia)
    .where(and(inArray(productMedia.productId, ids), eq(productMedia.isPrimary, true)))
    .orderBy(asc(productMedia.position));

  const primaryByProduct = new Map<string, { url: string; alt: string }>();
  for (const m of mediaRows) {
    if (!primaryByProduct.has(m.productId)) {
      primaryByProduct.set(m.productId, {
        url: m.url ?? productPhotoPublicUrl(m.storagePath),
        alt: m.alt ?? "",
      });
    }
  }

  return rows.map((r) => ({
    id: r.id,
    slug: r.slug ?? "",
    titleEn: r.titleEn,
    basePriceInr: r.basePriceInr,
    giTagCertified: r.giTagCertified,
    giTagRegion: r.giTagRegion,
    bulkOnly: r.bulkOnly,
    exportReadinessScore: r.exportReadinessScore,
    sellerTier: r.sellerTier,
    sellerName: sellerDisplayName({
      businessName: r.sellerBusinessName,
      personalName: r.sellerName,
    }),
    sellerLocation:
      r.sellerCity && r.sellerState
        ? `${r.sellerCity}, ${r.sellerState}`
        : (r.sellerCity ?? r.sellerState ?? null),
    primaryPhoto: primaryByProduct.get(r.id) ?? null,
  }));
}
