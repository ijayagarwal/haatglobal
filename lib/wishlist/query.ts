import "server-only";

/**
 * Read-side helpers for the wishlist.
 *
 *   getWishlistProductIds(userId) → Set<productId>
 *   loadWishlistItems(userId)     → array of items hydrated for /account/wishlist.
 *
 * Anonymous callers pass `userId=null` and get an empty Set / empty array
 * without hitting the DB. That keeps grid surfaces (category, search, related
 * rows) honest for guest visitors — the heart starts outline, the click
 * routes to `/login?next=...`.
 */

import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { productMedia, products, sellers, users, wishlistItems, wishlists } from "@/lib/db/schema";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { productPhotoPublicUrl } from "@/lib/storage/products";

export async function getWishlistProductIds(userId: string | null): Promise<Set<string>> {
  if (!userId) return new Set();
  const rows = await db
    .select({ productId: wishlistItems.productId })
    .from(wishlistItems)
    .innerJoin(wishlists, eq(wishlists.id, wishlistItems.wishlistId))
    .where(eq(wishlists.userId, userId));
  return new Set(rows.map((r) => r.productId));
}

export type WishlistItemForUi = {
  id: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  basePriceInr: number | null;
  sellerName: string;
  primaryPhotoUrl: string | null;
  addedAt: Date;
  sellerId: string;
};

/**
 * Items hydrated for the /account/wishlist surface — newest-first, with
 * the primary photo + seller display name. Skips items whose product was
 * unpublished or deleted (cascade handles the latter; the former is
 * filtered here so the page never lists a no-longer-available piece).
 */
export async function loadWishlistItems(userId: string): Promise<WishlistItemForUi[]> {
  const rows = await db
    .select({
      id: wishlistItems.id,
      addedAt: wishlistItems.createdAt,
      productId: products.id,
      productSlug: products.slug,
      productTitle: products.titleEn,
      basePriceInr: products.basePriceInr,
      sellerId: products.sellerId,
      sellerName: users.name,
      sellerBusinessName: sellers.businessName,
    })
    .from(wishlistItems)
    .innerJoin(wishlists, eq(wishlists.id, wishlistItems.wishlistId))
    .innerJoin(products, eq(products.id, wishlistItems.productId))
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(wishlists.userId, userId), eq(products.status, "published")))
    .orderBy(asc(wishlistItems.createdAt));

  if (rows.length === 0) return [];

  // Primary photos in one IN-query (same pattern as the category page).
  const ids = rows.map((r) => r.productId);
  const media = await db
    .select({
      productId: productMedia.productId,
      storagePath: productMedia.storagePath,
      url: productMedia.url,
    })
    .from(productMedia)
    .where(eq(productMedia.isPrimary, true));
  const photoByProduct = new Map<string, string>();
  for (const m of media) {
    if (!ids.includes(m.productId)) continue;
    if (!photoByProduct.has(m.productId)) {
      photoByProduct.set(m.productId, m.url ?? productPhotoPublicUrl(m.storagePath));
    }
  }

  return rows.map((r) => ({
    id: r.id,
    productId: r.productId,
    productSlug: r.productSlug ?? "",
    productTitle: r.productTitle,
    basePriceInr: r.basePriceInr,
    sellerId: r.sellerId,
    sellerName: sellerDisplayName({
      businessName: r.sellerBusinessName,
      personalName: r.sellerName,
    }),
    primaryPhotoUrl: photoByProduct.get(r.productId) ?? null,
    addedAt: r.addedAt,
  }));
}
