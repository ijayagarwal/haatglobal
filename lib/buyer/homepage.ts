import "server-only";

/**
 * Homepage data fetcher (P3.C076-080).
 *
 * One round of parallel queries that the editorial home (§09 B-01)
 * renders against. Replaces what was static placeholder copy with real
 * seeded data.
 *
 *   • heroProduct        — highest-ERS GI-certified published product.
 *                          Hero photo + seller + region drives the hero
 *                          overlay; copy is templated, not hand-written.
 *                          Phase 6 swaps this for a `featured_collections.
 *                          is_featured=true` lookup once the CMS-lite
 *                          surface (P6.C016-020) lands.
 *   • giTreasures        — top 4 GI-certified by ERS desc.
 *   • justLanded         — most-recent 8 published by publishedAt desc.
 *   • featuredArtisans   — up to 6 sellers with `storyPublished=true`,
 *                          newest stories first. The horizontal scroll-
 *                          snap row at the bottom of the home page.
 *
 * Returns `ProductCardItem[]` shapes wherever possible so the existing
 * <ProductCard /> renders the data without per-section adapters.
 */

import { and, desc, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";
import type { ProductCardItem } from "@/components/buyer/product/ProductCard";
import { db } from "@/lib/db/client";
import {
  collections,
  productMedia,
  products,
  sellerStories,
  sellers,
  users,
} from "@/lib/db/schema";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { storyPublicUrl } from "@/lib/storage/story";

export type HeroProduct = {
  slug: string;
  titleEn: string;
  giRegion: string | null;
  sellerName: string;
  sellerCity: string | null;
  sellerState: string | null;
  photoUrl: string | null;
};

/**
 * The homepage hero prefers a featured collection if one is published.
 * Falls back to the top-ERS GI product (HeroProduct) when no collection is
 * featured, then to a static layout when no GI product exists either.
 */
export type HeroCollection = {
  slug: string;
  nameEn: string;
  kicker: string | null;
  introEn: string | null;
  heroImageUrl: string | null;
  heroOverlayTint: string | null;
};

export type HomepageArtisan = {
  slug: string;
  name: string;
  craft: string | null;
  city: string | null;
  state: string | null;
  portraitUrl: string | null;
};

export type HomepageData = {
  heroCollection: HeroCollection | null;
  hero: HeroProduct | null;
  giTreasures: ProductCardItem[];
  justLanded: ProductCardItem[];
  artisans: HomepageArtisan[];
};

const TREASURES_LIMIT = 4;
const JUST_LANDED_LIMIT = 8;
const ARTISANS_LIMIT = 6;

export async function loadHomepageData(): Promise<HomepageData> {
  // Fan out reads in parallel. The hero now has two candidates:
  //   1. featured collection (preferred — editorial CMS shape, P3.C081)
  //   2. top-ERS GI product   (fallback — rule-based pick, P3.C076)
  // We fetch both unconditionally and let the renderer choose; lets us
  // change the priority later without a query-cardinality regression.
  // Time-gate the featured-collection query: a publishedAt in the future
  // is "scheduled", not live, and must not appear in the hero. P6.C017.
  const now = new Date();
  const [featuredCollectionRow, heroRow, treasuresRaw, justLandedRaw, artisansRaw] =
    await Promise.all([
      db
        .select({
          slug: collections.slug,
          nameEn: collections.nameEn,
          kicker: collections.kicker,
          introEn: collections.introEn,
          heroImageUrl: collections.heroImageUrl,
          heroOverlayTint: collections.heroOverlayTint,
        })
        .from(collections)
        .where(
          and(
            eq(collections.isFeatured, true),
            isNotNull(collections.publishedAt),
            lte(collections.publishedAt, now),
          ),
        )
        .orderBy(desc(collections.updatedAt))
        .limit(1),
      db
        .select({
          slug: products.slug,
          titleEn: products.titleEn,
          giRegion: products.giTagRegion,
          photoStoragePath: productMedia.storagePath,
          photoUrl: productMedia.url,
          sellerName: users.name,
          sellerBusinessName: sellers.businessName,
          sellerCity: sellers.city,
          sellerState: sellers.state,
        })
        .from(products)
        .innerJoin(sellers, eq(sellers.id, products.sellerId))
        .leftJoin(users, eq(users.id, sellers.userId))
        .leftJoin(
          productMedia,
          and(eq(productMedia.productId, products.id), eq(productMedia.isPrimary, true)),
        )
        .where(and(eq(products.status, "published"), eq(products.giTagCertified, true)))
        .orderBy(desc(products.exportReadinessScore), desc(products.publishedAt))
        .limit(1),
      selectCards()
        .where(and(eq(products.status, "published"), eq(products.giTagCertified, true)))
        .orderBy(desc(products.exportReadinessScore), desc(products.publishedAt))
        .limit(TREASURES_LIMIT),
      selectCards()
        .where(eq(products.status, "published"))
        .orderBy(desc(products.publishedAt))
        .limit(JUST_LANDED_LIMIT),
      db
        .select({
          slug: sellerStories.slug,
          craft: sellerStories.craft,
          workshopPhotos: sellerStories.workshopPhotos,
          storyUpdatedAt: sellerStories.storyUpdatedAt,
          sellerCity: sellers.city,
          sellerState: sellers.state,
          sellerName: users.name,
          sellerBusinessName: sellers.businessName,
        })
        .from(sellerStories)
        .innerJoin(sellers, eq(sellers.id, sellerStories.sellerId))
        .leftJoin(users, eq(users.id, sellers.userId))
        .where(and(eq(sellers.storyPublished, true), isNotNull(sellerStories.slug)))
        .orderBy(
          // Admin-curated stories (featuredAt set) lead, then newest
          // by storyUpdatedAt. NULLS LAST keeps unfeatured at the
          // bottom of the strip. P6.C019.
          sql`${sellerStories.featuredAt} DESC NULLS LAST`,
          desc(sellerStories.storyUpdatedAt),
        )
        .limit(ARTISANS_LIMIT),
    ]);

  // Hero — pick the single row + resolve its photo.
  const heroRaw = heroRow[0];
  const hero: HeroProduct | null = heroRaw
    ? {
        slug: heroRaw.slug ?? "",
        titleEn: heroRaw.titleEn,
        giRegion: heroRaw.giRegion,
        sellerName: sellerDisplayName({
          businessName: heroRaw.sellerBusinessName,
          personalName: heroRaw.sellerName,
        }),
        sellerCity: heroRaw.sellerCity,
        sellerState: heroRaw.sellerState,
        photoUrl:
          heroRaw.photoUrl ??
          (heroRaw.photoStoragePath ? productPhotoPublicUrl(heroRaw.photoStoragePath) : null),
      }
    : null;

  // Treasures + Just Landed: hydrate primary photos in one shared query.
  const cardIds = Array.from(new Set([...treasuresRaw, ...justLandedRaw].map((r) => r.id)));
  const photoByProduct =
    cardIds.length === 0
      ? new Map<string, { url: string; alt: string }>()
      : await fetchPrimaryPhotos(cardIds);

  const featuredCollectionRaw = featuredCollectionRow[0];
  const heroCollection: HeroCollection | null = featuredCollectionRaw
    ? {
        slug: featuredCollectionRaw.slug,
        nameEn: featuredCollectionRaw.nameEn,
        kicker: featuredCollectionRaw.kicker,
        introEn: featuredCollectionRaw.introEn,
        heroImageUrl: featuredCollectionRaw.heroImageUrl,
        heroOverlayTint: featuredCollectionRaw.heroOverlayTint,
      }
    : null;

  return {
    heroCollection,
    hero,
    giTreasures: treasuresRaw.map((r) => toCardItem(r, photoByProduct)),
    justLanded: justLandedRaw.map((r) => toCardItem(r, photoByProduct)),
    artisans: artisansRaw.map((r) => ({
      slug: r.slug,
      name: sellerDisplayName({ businessName: r.sellerBusinessName, personalName: r.sellerName }),
      craft: r.craft,
      city: r.sellerCity,
      state: r.sellerState,
      portraitUrl: artisanPortrait(r.workshopPhotos),
    })),
  };
}

// ---------------------------------------------------------------------------
// Helpers — keep the body of loadHomepageData readable.
// ---------------------------------------------------------------------------

function selectCards() {
  return db
    .select({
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
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .$dynamic();
}

type RawCardRow = Awaited<ReturnType<ReturnType<typeof selectCards>["limit"]>>[number];

async function fetchPrimaryPhotos(
  ids: string[],
): Promise<Map<string, { url: string; alt: string }>> {
  const rows = await db
    .select({
      productId: productMedia.productId,
      storagePath: productMedia.storagePath,
      url: productMedia.url,
      alt: productMedia.alt,
    })
    .from(productMedia)
    .where(and(inArray(productMedia.productId, ids), eq(productMedia.isPrimary, true)));
  const map = new Map<string, { url: string; alt: string }>();
  for (const m of rows) {
    if (!map.has(m.productId)) {
      map.set(m.productId, {
        url: m.url ?? productPhotoPublicUrl(m.storagePath),
        alt: m.alt ?? "",
      });
    }
  }
  return map;
}

function toCardItem(
  r: RawCardRow,
  photos: Map<string, { url: string; alt: string }>,
): ProductCardItem {
  return {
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
    primaryPhoto: photos.get(r.id) ?? null,
  };
}

function artisanPortrait(workshopPhotos: Array<{ path: string }> | null): string | null {
  const path = workshopPhotos?.[0]?.path ?? null;
  if (!path) return null;
  // Same rule as the product-page artisan card + the seller story page:
  // seed data carried full http(s) URLs; real seller uploads store a
  // canonical "story/{sellerId}/..." path that has to be resolved to its
  // public URL — otherwise an uploaded portrait silently never renders.
  return /^https?:\/\//.test(path) ? path : storyPublicUrl(path);
}
