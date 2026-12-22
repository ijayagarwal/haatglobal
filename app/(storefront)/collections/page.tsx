import { and, asc, desc, eq, isNotNull, lte, sql } from "drizzle-orm";
import type { Metadata } from "next";
import {
  type CollectionRow,
  CollectionsIndexView,
  GI_SLUG,
} from "@/components/buyer/collections/CollectionsIndexView";
import type { ProductCardItem } from "@/components/buyer/product/ProductCard";
import { getProfile } from "@/lib/auth/session";
import { findCollectionPieces, findGiTreasurePieces } from "@/lib/buyer/related";
import { db } from "@/lib/db/client";
import { collectionProducts, collections, productMedia, products } from "@/lib/db/schema";
import { resolveCurrency } from "@/lib/preferences/currency";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { getWishlistProductIds } from "@/lib/wishlist/query";

export const metadata: Metadata = {
  title: "India Collections",
  description:
    "Editorial picks across the haat — handwoven silks, jewellery, and craft, grouped for occasions and seasons.",
  alternates: { canonical: `${siteInfo.url}/collections` },
};

/** Product cards in the "inside the edit" row under the featured collection. */
const PREVIEW_COUNT = 4;

/**
 * /collections — the index of published India Collections. This file loads
 * the data; the layout (and why it is laid out that way) lives in
 * <CollectionsIndexView />.
 *
 * Counts are published pieces only, so a card never promises more than its
 * collection page shows. A collection with nothing published is passed down
 * as "being curated" rather than as a card.
 *
 * No filter sidebar — collections are themselves the filter.
 */
export default async function CollectionsIndexPage() {
  const now = new Date();
  const rows: CollectionRow[] = await db
    .select({
      id: collections.id,
      slug: collections.slug,
      nameEn: collections.nameEn,
      kicker: collections.kicker,
      introEn: collections.introEn,
      heroImageUrl: collections.heroImageUrl,
      heroOverlayTint: collections.heroOverlayTint,
      isFeatured: collections.isFeatured,
      // Counting products.id through a join that only matches published
      // rows makes this the number the collection page will really show.
      productCount: sql<number>`count(${products.id})::int`,
    })
    .from(collections)
    .leftJoin(collectionProducts, eq(collectionProducts.collectionId, collections.id))
    .leftJoin(
      products,
      and(eq(products.id, collectionProducts.productId), eq(products.status, "published")),
    )
    .where(and(isNotNull(collections.publishedAt), lte(collections.publishedAt, now)))
    .groupBy(collections.id)
    .orderBy(asc(collections.position));

  // Up to four product photos per collection — these ARE the card cover
  // (see <CollectionMosaic />). One query, grouped + sliced in JS (few
  // collections at MVP).
  const photoRows = await db
    .select({
      slug: collections.slug,
      url: productMedia.url,
      storagePath: productMedia.storagePath,
    })
    .from(collectionProducts)
    .innerJoin(collections, eq(collections.id, collectionProducts.collectionId))
    .innerJoin(products, eq(products.id, collectionProducts.productId))
    .innerJoin(
      productMedia,
      and(eq(productMedia.productId, products.id), eq(productMedia.isPrimary, true)),
    )
    .where(
      and(
        isNotNull(collections.publishedAt),
        lte(collections.publishedAt, now),
        eq(products.status, "published"),
      ),
    )
    .orderBy(asc(collectionProducts.position));
  const thumbsBySlug = new Map<string, string[]>();
  for (const p of photoRows) {
    const list = thumbsBySlug.get(p.slug) ?? [];
    if (list.length < 4) {
      list.push(p.url ?? productPhotoPublicUrl(p.storagePath));
      thumbsBySlug.set(p.slug, list);
    }
  }

  // GI Treasures is resolved dynamically on its own page (every published
  // GI-certified piece), so its count and cover come from that same source.
  if (rows.some((r) => r.slug === GI_SLUG)) {
    const giRows = await db
      .select({
        id: products.id,
        region: products.giTagRegion,
        url: productMedia.url,
        storagePath: productMedia.storagePath,
      })
      .from(products)
      .leftJoin(
        productMedia,
        and(eq(productMedia.productId, products.id), eq(productMedia.isPrimary, true)),
      )
      .where(and(eq(products.status, "published"), eq(products.giTagCertified, true)))
      .orderBy(desc(products.exportReadinessScore), desc(products.publishedAt));

    // Lead the mosaic with one piece per region, so the cover shows the
    // range of the edit rather than four shots of the same craft. The photo
    // join can repeat a product with more than one primary row; count each
    // piece once.
    const firstPerRegion: string[] = [];
    const spillover: string[] = [];
    const seenRegion = new Set<string>();
    const seenProducts = new Set<string>();
    for (const g of giRows) {
      if (seenProducts.has(g.id)) continue;
      seenProducts.add(g.id);
      const photo = g.url ?? (g.storagePath ? productPhotoPublicUrl(g.storagePath) : null);
      if (!photo) continue;
      const region = g.region?.trim().toLowerCase() || photo;
      if (seenRegion.has(region)) {
        spillover.push(photo);
      } else {
        seenRegion.add(region);
        firstPerRegion.push(photo);
      }
    }
    thumbsBySlug.set(GI_SLUG, [...firstPerRegion, ...spillover].slice(0, 4));
    for (const r of rows) {
      if (r.slug === GI_SLUG) r.productCount = seenProducts.size;
    }
  }

  const live = rows.filter((r) => r.productCount > 0);
  const curating = rows.filter((r) => r.productCount === 0);
  const featured = live.find((r) => r.isFeatured) ?? live[0] ?? null;
  const rest = live.filter((r) => r !== featured);

  const profile = await getProfile();
  const [candidates, wishlistIds, displayCurrency] = await Promise.all([
    !featured
      ? Promise.resolve([] as ProductCardItem[])
      : featured.slug === GI_SLUG
        ? findGiTreasurePieces(PREVIEW_COUNT + 4)
        : findCollectionPieces(featured.id, PREVIEW_COUNT + 4),
    getWishlistProductIds(profile?.id ?? null),
    resolveCurrency(),
  ]);
  // The cards sit right under the mosaic, so prefer pieces the mosaic isn't
  // already showing; fall back to repeats only when the edit is that small.
  const featuredThumbs = featured ? (thumbsBySlug.get(featured.slug) ?? []) : [];
  const shown = new Set(featuredThumbs);
  const preview = [
    ...candidates.filter((c) => !c.primaryPhoto || !shown.has(c.primaryPhoto.url)),
    ...candidates.filter((c) => c.primaryPhoto && shown.has(c.primaryPhoto.url)),
  ].slice(0, PREVIEW_COUNT);

  return (
    <CollectionsIndexView
      featured={featured}
      rest={rest}
      curating={curating}
      thumbsBySlug={thumbsBySlug}
      preview={preview}
      wishlistIds={wishlistIds}
      isAuthenticated={profile !== null}
      displayCurrency={displayCurrency}
    />
  );
}
