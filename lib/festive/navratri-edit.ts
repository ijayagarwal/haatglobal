import "server-only";

/**
 * The Navratri edit — live listings that fit each festive shelf
 * (lib/festive/navratri.ts), as product cards. A piece appears on the first
 * shelf it fits, so the page never repeats itself. Fails soft: festive
 * content must never take the homepage down.
 */

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { ProductCardItem } from "@/components/buyer/product/ProductCard";
import { db } from "@/lib/db/client";
import { productMedia, products, sellers, users } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { NAVRATRI_SHELVES, type NavratriShelfKey, shelfPattern } from "./navratri";

export type NavratriShelf = {
  key: NavratriShelfKey;
  title: string;
  caption: string;
  items: ProductCardItem[];
};

function shelfQuery(pattern: string, limit: number) {
  return db
    .select({
      id: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      basePriceInr: products.basePriceInr,
      giTagCertified: products.giTagCertified,
      giTagRegion: products.giTagRegion,
      exportReadinessScore: products.exportReadinessScore,
      bulkOnly: products.bulkOnly,
      sellerTier: sellers.tier,
      sellerName: users.name,
      sellerBusinessName: sellers.businessName,
      sellerCity: sellers.city,
      sellerState: sellers.state,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(products.status, "published"), sql`${products.titleEn} ~* ${pattern}`))
    .orderBy(desc(products.orderCount), sql`${products.publishedAt} DESC NULLS LAST`)
    .limit(limit);
}

export async function loadNavratriEdit(perShelf = 8): Promise<NavratriShelf[]> {
  try {
    const raw = await Promise.all(
      NAVRATRI_SHELVES.map((s) => shelfQuery(shelfPattern(s.words), perShelf * 2)),
    );
    const seen = new Set<string>();
    const picked = raw.map((rows) =>
      rows
        .filter((r) => {
          if (seen.has(r.id)) return false;
          seen.add(r.id);
          return true;
        })
        .slice(0, perShelf),
    );
    const ids = picked.flat().map((r) => r.id);
    const photos = new Map<string, { url: string; alt: string }>();
    if (ids.length > 0) {
      const media = await db
        .select({
          productId: productMedia.productId,
          storagePath: productMedia.storagePath,
          url: productMedia.url,
          alt: productMedia.alt,
        })
        .from(productMedia)
        .where(and(inArray(productMedia.productId, ids), eq(productMedia.isPrimary, true)));
      for (const m of media) {
        if (!photos.has(m.productId)) {
          photos.set(m.productId, {
            url: m.url ?? productPhotoPublicUrl(m.storagePath),
            alt: m.alt ?? "",
          });
        }
      }
    }
    return NAVRATRI_SHELVES.map((s, i) => ({
      key: s.key,
      title: s.title,
      caption: s.caption,
      items: (picked[i] ?? []).map(
        (r): ProductCardItem => ({
          id: r.id,
          slug: r.slug ?? "",
          titleEn: r.titleEn,
          basePriceInr: r.basePriceInr,
          giTagCertified: r.giTagCertified,
          giTagRegion: r.giTagRegion,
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
          bulkOnly: r.bulkOnly,
        }),
      ),
    }));
  } catch (err) {
    log.warn(
      { err: err instanceof Error ? err.message : String(err) },
      "navratri edit failed to load — rendering without it",
    );
    return NAVRATRI_SHELVES.map((s) => ({
      key: s.key,
      title: s.title,
      caption: s.caption,
      items: [],
    }));
  }
}
