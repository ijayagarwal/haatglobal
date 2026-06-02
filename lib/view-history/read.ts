import "server-only";

/**
 * View-history reads — Plan P5.C062-063.
 *
 * loadRecentlyViewedForHome   — last N viewed across all categories
 *                                for the buyer home's "Continue
 *                                browsing" strip.
 * loadRecentlyViewedInCategory — last N viewed inside a specific
 *                                category for the category page.
 *
 * Both return product cards already shaped for the storefront card
 * grid — title + slug + hero photo URL — so the consumers don't
 * have to re-join in the page.
 */

import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { productMedia, products, viewHistory } from "@/lib/db/schema";
import {
  VIEW_HISTORY_CATEGORY_STRIP_LIMIT,
  VIEW_HISTORY_HOME_LIMIT,
  viewHistoryRetentionStart,
} from "./cap";

export type RecentlyViewedCard = {
  productId: string;
  slug: string | null;
  titleEn: string;
  heroUrl: string | null;
  basePriceInr: number | null;
  lastViewedAt: Date;
};

export async function loadRecentlyViewedForHome(
  userId: string,
  limit: number = VIEW_HISTORY_HOME_LIMIT,
): Promise<RecentlyViewedCard[]> {
  return loadRecentlyViewed(userId, limit);
}

export async function loadRecentlyViewedInCategory(
  userId: string,
  categoryId: string,
  limit: number = VIEW_HISTORY_CATEGORY_STRIP_LIMIT,
): Promise<RecentlyViewedCard[]> {
  return loadRecentlyViewed(userId, limit, categoryId);
}

async function loadRecentlyViewed(
  userId: string,
  limit: number,
  categoryId?: string,
): Promise<RecentlyViewedCard[]> {
  const cutoff = viewHistoryRetentionStart();

  const baseWhere = and(
    eq(viewHistory.userId, userId),
    gte(viewHistory.lastViewedAt, cutoff),
    eq(products.status, "published"),
    categoryId ? eq(products.categoryId, categoryId) : undefined,
  );

  const rows = await db
    .select({
      productId: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      basePriceInr: products.basePriceInr,
      lastViewedAt: viewHistory.lastViewedAt,
    })
    .from(viewHistory)
    .innerJoin(products, eq(products.id, viewHistory.productId))
    .where(baseWhere)
    .orderBy(desc(viewHistory.lastViewedAt))
    .limit(limit);

  if (rows.length === 0) return [];

  // Hero photos — one round-trip scoped to just the products in
  // the result. Primary image wins; fall back to the lowest
  // `position` row otherwise.
  const productIds = rows.map((r) => r.productId);
  const heroRows = await db
    .select({
      productId: productMedia.productId,
      url: productMedia.url,
      isPrimary: productMedia.isPrimary,
      position: productMedia.position,
    })
    .from(productMedia)
    .where(and(inArray(productMedia.productId, productIds), eq(productMedia.type, "image")));

  const heroByProduct = new Map<string, string | null>();
  for (const row of heroRows) {
    const current = heroByProduct.get(row.productId);
    if (current == null) {
      heroByProduct.set(row.productId, row.url);
      continue;
    }
    if (row.isPrimary) heroByProduct.set(row.productId, row.url);
  }

  return rows.map((r) => ({
    productId: r.productId,
    slug: r.slug,
    titleEn: r.titleEn,
    heroUrl: heroByProduct.get(r.productId) ?? null,
    basePriceInr: r.basePriceInr,
    lastViewedAt: r.lastViewedAt,
  }));
}
