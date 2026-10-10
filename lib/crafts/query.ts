import "server-only";

/**
 * DB-backed region data for /crafts. Regions are the makers' home states,
 * derived from sellers.state on published products — no separate taxonomy.
 */

import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { ProductCardItem } from "@/components/buyer/product/ProductCard";
import { db } from "@/lib/db/client";
import { productMedia, products, sellers, users } from "@/lib/db/schema";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { slugifyRegion } from "./regions";

export type RegionSummary = {
  slug: string;
  /** A human display name (first state spelling seen for this slug). */
  displayName: string;
  /** Published-product count across all states that map to this slug. */
  count: number;
  /** The raw state strings that slugify to this region (for the product query). */
  states: string[];
};

/** Every region (maker state) that has at least one published product. */
export async function loadPublishedRegions(): Promise<RegionSummary[]> {
  const rows = await db
    .select({ state: sellers.state, n: sql<number>`count(*)::int` })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.status, "published"), isNotNull(sellers.state)))
    .groupBy(sellers.state);

  const bySlug = new Map<string, RegionSummary>();
  for (const r of rows) {
    const state = (r.state ?? "").trim();
    if (!state) continue;
    const slug = slugifyRegion(state);
    if (!slug) continue;
    const existing = bySlug.get(slug);
    if (existing) {
      existing.count += r.n;
      if (!existing.states.includes(state)) existing.states.push(state);
    } else {
      bySlug.set(slug, { slug, displayName: state, count: r.n, states: [state] });
    }
  }
  return [...bySlug.values()].sort((a, b) => b.count - a.count);
}

export async function findRegionBySlug(slug: string): Promise<RegionSummary | undefined> {
  const regions = await loadPublishedRegions();
  return regions.find((r) => r.slug === slug);
}

const cardColumns = {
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
} as const;

/** Published products whose maker is in one of `states`, newest first. */
export async function loadRegionProducts(states: string[], limit = 48): Promise<ProductCardItem[]> {
  if (states.length === 0) return [];

  const rows = await db
    .select(cardColumns)
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(products.status, "published"), inArray(sellers.state, states)))
    .orderBy(desc(products.publishedAt))
    .limit(limit);

  const ids = rows.map((r) => r.id);
  const media =
    ids.length === 0
      ? []
      : await db
          .select({
            productId: productMedia.productId,
            storagePath: productMedia.storagePath,
            url: productMedia.url,
            alt: productMedia.alt,
          })
          .from(productMedia)
          .where(and(inArray(productMedia.productId, ids), eq(productMedia.isPrimary, true)));
  const photoByProduct = new Map<string, { url: string; alt: string }>();
  for (const m of media) {
    if (!photoByProduct.has(m.productId)) {
      photoByProduct.set(m.productId, {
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
    primaryPhoto: photoByProduct.get(r.id) ?? null,
  }));
}
