import "server-only";

/**
 * haat Ads — reads for the seller studio and the admin queue.
 */

import { and, asc, desc, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  type AdCampaign,
  type AdCampaignStatus,
  adCampaigns,
  productMedia,
  products,
  sellers,
  users,
} from "@/lib/db/schema";
import { productPhotoPublicUrl } from "@/lib/storage/products";

export type AdProductOption = {
  id: string;
  slug: string;
  title: string;
  photoUrl: string | null;
  basePriceInr: number | null;
};

/** Primary photo per product, one query. */
async function photosFor(productIds: string[]): Promise<Map<string, string>> {
  if (productIds.length === 0) return new Map();
  const rows = await db
    .select({
      productId: productMedia.productId,
      storagePath: productMedia.storagePath,
      url: productMedia.url,
    })
    .from(productMedia)
    .where(and(inArray(productMedia.productId, productIds), eq(productMedia.isPrimary, true)));
  const out = new Map<string, string>();
  for (const r of rows) {
    if (!out.has(r.productId)) out.set(r.productId, r.url ?? productPhotoPublicUrl(r.storagePath));
  }
  return out;
}

/** The seller's published listings — what a campaign can promote. */
export async function loadPromotableProducts(sellerId: string): Promise<AdProductOption[]> {
  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      title: products.titleEn,
      basePriceInr: products.basePriceInr,
    })
    .from(products)
    .where(and(eq(products.sellerId, sellerId), eq(products.status, "published")))
    .orderBy(desc(products.orderCount), desc(products.publishedAt))
    .limit(200);
  const photos = await photosFor(rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug ?? "",
    title: r.title,
    photoUrl: photos.get(r.id) ?? null,
    basePriceInr: r.basePriceInr,
  }));
}

export async function loadSellerCampaigns(sellerId: string): Promise<AdCampaign[]> {
  return db
    .select()
    .from(adCampaigns)
    .where(eq(adCampaigns.sellerId, sellerId))
    .orderBy(desc(adCampaigns.createdAt));
}

/** Products on a campaign, in the order they were picked. */
export async function loadCampaignProducts(productIds: string[]): Promise<AdProductOption[]> {
  if (productIds.length === 0) return [];
  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      title: products.titleEn,
      basePriceInr: products.basePriceInr,
    })
    .from(products)
    .where(inArray(products.id, productIds));
  const photos = await photosFor(rows.map((r) => r.id));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return productIds
    .map((id) => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => ({
      id: r.id,
      slug: r.slug ?? "",
      title: r.title,
      photoUrl: photos.get(r.id) ?? null,
      basePriceInr: r.basePriceInr,
    }));
}

export type AdminCampaignRow = {
  campaign: AdCampaign;
  sellerName: string | null;
  sellerCity: string | null;
  sellerState: string | null;
};

export async function listCampaignsForAdmin(
  statuses: AdCampaignStatus[] | null,
): Promise<AdminCampaignRow[]> {
  const where: SQL | undefined =
    statuses && statuses.length > 0 ? inArray(adCampaigns.status, statuses) : undefined;
  const rows = await db
    .select({
      campaign: adCampaigns,
      sellerName: sellers.businessName,
      sellerCity: sellers.city,
      sellerState: sellers.state,
    })
    .from(adCampaigns)
    .innerJoin(sellers, eq(sellers.id, adCampaigns.sellerId))
    .where(where)
    .orderBy(asc(adCampaigns.createdAt))
    .limit(300);
  return rows;
}

export type AdminCampaignDetail = AdminCampaignRow & {
  sellerUserId: string;
  contactEmail: string | null;
  accountPhone: string | null;
  sellerPersonalName: string | null;
  products: AdProductOption[];
};

export async function loadCampaignForAdmin(id: string): Promise<AdminCampaignDetail | null> {
  const [row] = await db
    .select({
      campaign: adCampaigns,
      sellerName: sellers.businessName,
      sellerCity: sellers.city,
      sellerState: sellers.state,
      sellerUserId: sellers.userId,
      contactEmail: users.email,
      accountPhone: users.phone,
      sellerPersonalName: users.name,
    })
    .from(adCampaigns)
    .innerJoin(sellers, eq(sellers.id, adCampaigns.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(eq(adCampaigns.id, id))
    .limit(1);
  if (!row) return null;
  return { ...row, products: await loadCampaignProducts(row.campaign.productIds) };
}
