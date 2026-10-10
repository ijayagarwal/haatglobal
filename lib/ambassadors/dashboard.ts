import "server-only";

/**
 * Reads for the ambassador studio (/ambassador/*) and the admin views.
 * Server-only. Earnings are INR paise throughout; pages format them.
 *
 * The share catalogue returns what an ambassador would EARN per piece, not
 * the seller's price it's computed from.
 */

import { and, count, desc, eq, gte, ilike, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  ambassadorClicks,
  ambassadorEarnings,
  ambassadorPayouts,
  ambassadors,
  orderItems,
  orders,
  productMedia,
  products,
  resaleLinks,
  sellers,
} from "@/lib/db/schema";
import { effectiveSellerPrice } from "@/lib/pricing/markup";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { earningsPerUnit, effectiveResaleMargin } from "./rules";

export type EarningTotals = {
  pendingInrMinor: number;
  approvedInrMinor: number;
  paidInrMinor: number;
  reversedInrMinor: number;
  /** Approved and not yet in a payout — what the next payout would pay. */
  availableInrMinor: number;
};

export async function loadEarningTotals(ambassadorId: string): Promise<EarningTotals> {
  const rows = await db
    .select({
      status: ambassadorEarnings.status,
      unpaid: sql<boolean>`${ambassadorEarnings.payoutId} IS NULL`,
      total: sql<number>`COALESCE(SUM(${ambassadorEarnings.amountInrMinor}), 0)::bigint`,
    })
    .from(ambassadorEarnings)
    .where(eq(ambassadorEarnings.ambassadorId, ambassadorId))
    .groupBy(ambassadorEarnings.status, sql`${ambassadorEarnings.payoutId} IS NULL`);
  const t: EarningTotals = {
    pendingInrMinor: 0,
    approvedInrMinor: 0,
    paidInrMinor: 0,
    reversedInrMinor: 0,
    availableInrMinor: 0,
  };
  for (const r of rows) {
    const n = Number(r.total);
    if (r.status === "pending") t.pendingInrMinor += n;
    if (r.status === "approved") {
      t.approvedInrMinor += n;
      if (r.unpaid) t.availableInrMinor += n;
    }
    if (r.status === "paid") t.paidInrMinor += n;
    if (r.status === "reversed") t.reversedInrMinor += n;
  }
  return t;
}

export async function loadActivityStats(ambassadorId: string) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [clicks30, clicksAll, orders30, ordersAll] = await Promise.all([
    db
      .select({ n: count() })
      .from(ambassadorClicks)
      .where(
        and(
          eq(ambassadorClicks.ambassadorId, ambassadorId),
          gte(ambassadorClicks.createdAt, since),
        ),
      ),
    db
      .select({ n: count() })
      .from(ambassadorClicks)
      .where(eq(ambassadorClicks.ambassadorId, ambassadorId)),
    db
      .select({ n: sql<number>`COUNT(DISTINCT ${ambassadorEarnings.orderId})::int` })
      .from(ambassadorEarnings)
      .where(
        and(
          eq(ambassadorEarnings.ambassadorId, ambassadorId),
          ne(ambassadorEarnings.status, "reversed"),
          gte(ambassadorEarnings.createdAt, since),
        ),
      ),
    db
      .select({ n: sql<number>`COUNT(DISTINCT ${ambassadorEarnings.orderId})::int` })
      .from(ambassadorEarnings)
      .where(
        and(
          eq(ambassadorEarnings.ambassadorId, ambassadorId),
          ne(ambassadorEarnings.status, "reversed"),
        ),
      ),
  ]);
  const c30 = clicks30[0]?.n ?? 0;
  const o30 = Number(orders30[0]?.n ?? 0);
  return {
    clicks30: c30,
    clicksAll: clicksAll[0]?.n ?? 0,
    orders30: o30,
    ordersAll: Number(ordersAll[0]?.n ?? 0),
    conversion30: c30 > 0 ? o30 / c30 : null,
  };
}

export type EarningRow = {
  id: string;
  kind: "commission" | "resale_margin" | "adjustment";
  status: "pending" | "approved" | "paid" | "reversed";
  amountInrMinor: number;
  rateBps: number | null;
  createdAt: Date;
  approvedAt: Date | null;
  reverseReason: string | null;
  note: string | null;
  orderNumber: string | null;
  itemTitle: string | null;
  qty: number | null;
};

export async function loadEarnings(ambassadorId: string, limit = 100): Promise<EarningRow[]> {
  return db
    .select({
      id: ambassadorEarnings.id,
      kind: ambassadorEarnings.kind,
      status: ambassadorEarnings.status,
      amountInrMinor: ambassadorEarnings.amountInrMinor,
      rateBps: ambassadorEarnings.rateBps,
      createdAt: ambassadorEarnings.createdAt,
      approvedAt: ambassadorEarnings.approvedAt,
      reverseReason: ambassadorEarnings.reverseReason,
      note: ambassadorEarnings.note,
      orderNumber: orders.orderNumber,
      itemTitle: orderItems.titleSnapshot,
      qty: orderItems.qty,
    })
    .from(ambassadorEarnings)
    .leftJoin(orders, eq(orders.id, ambassadorEarnings.orderId))
    .leftJoin(orderItems, eq(orderItems.id, ambassadorEarnings.orderItemId))
    .where(eq(ambassadorEarnings.ambassadorId, ambassadorId))
    .orderBy(desc(ambassadorEarnings.createdAt))
    .limit(limit);
}

export async function loadPayoutHistory(ambassadorId: string) {
  return db
    .select()
    .from(ambassadorPayouts)
    .where(eq(ambassadorPayouts.ambassadorId, ambassadorId))
    .orderBy(desc(ambassadorPayouts.paidAt))
    .limit(50);
}

async function primaryPhotos(productIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (productIds.length === 0) return out;
  const rows = await db
    .select({
      productId: productMedia.productId,
      storagePath: productMedia.storagePath,
      url: productMedia.url,
      isPrimary: productMedia.isPrimary,
      position: productMedia.position,
    })
    .from(productMedia)
    .where(inArray(productMedia.productId, productIds));
  rows.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.position - b.position);
  for (const m of rows) {
    if (!out.has(m.productId)) out.set(m.productId, m.url ?? productPhotoPublicUrl(m.storagePath));
  }
  return out;
}

export type ShareCatalogItem = {
  id: string;
  slug: string;
  title: string;
  photoUrl: string | null;
  listPriceInrMinor: number;
  /** Commission per unit sold through the ambassador, INR paise. */
  earnPerUnitInrMinor: number;
  sellerName: string | null;
  resaleLinkCode: string | null;
};

export async function loadShareCatalog(input: {
  ambassadorId: string;
  commissionBps: number;
  q?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ items: ShareCatalogItem[]; total: number }> {
  const pageSize = input.pageSize ?? 24;
  const page = Math.max(1, input.page ?? 1);
  const conditions = [
    eq(products.status, "published"),
    eq(products.bulkOnly, false),
    isNotNull(products.basePriceInr),
  ];
  const q = input.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    conditions.push(or(ilike(products.titleEn, like), ilike(sellers.businessName, like)) as never);
  }
  const where = and(...conditions);
  const [rows, totalRows] = await Promise.all([
    db
      .select({
        id: products.id,
        slug: products.slug,
        title: products.titleEn,
        basePriceInr: products.basePriceInr,
        sellerPriceInr: products.sellerPriceInr,
        sellerName: sellers.businessName,
      })
      .from(products)
      .innerJoin(sellers, eq(sellers.id, products.sellerId))
      .where(where)
      .orderBy(desc(products.orderCount), desc(products.publishedAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({ n: count() })
      .from(products)
      .innerJoin(sellers, eq(sellers.id, products.sellerId))
      .where(where),
  ]);
  const ids = rows.map((r) => r.id);
  const [photos, links] = await Promise.all([
    primaryPhotos(ids),
    ids.length === 0
      ? Promise.resolve([])
      : db
          .select({ productId: resaleLinks.productId, code: resaleLinks.code })
          .from(resaleLinks)
          .where(
            and(
              eq(resaleLinks.ambassadorId, input.ambassadorId),
              inArray(resaleLinks.productId, ids),
            ),
          ),
  ]);
  const linkByProduct = new Map(links.map((l) => [l.productId, l.code]));
  return {
    total: totalRows[0]?.n ?? 0,
    items: rows.map((r) => ({
      id: r.id,
      slug: r.slug ?? "",
      title: r.title,
      photoUrl: photos.get(r.id) ?? null,
      listPriceInrMinor: r.basePriceInr ?? 0,
      earnPerUnitInrMinor: earningsPerUnit(
        effectiveSellerPrice(r.sellerPriceInr, r.basePriceInr) ?? 0,
        input.commissionBps,
      ),
      sellerName: r.sellerName,
      resaleLinkCode: linkByProduct.get(r.id) ?? null,
    })),
  };
}

export type ResaleLinkRow = {
  id: string;
  code: string;
  active: boolean;
  note: string | null;
  viewCount: number;
  productId: string;
  productSlug: string;
  productTitle: string;
  productStatus: string;
  photoUrl: string | null;
  listPriceInrMinor: number;
  marginInrMinor: number;
  /** Margin actually applied today (capped against the current list price). */
  effectiveMarginInrMinor: number;
  earnPerUnitInrMinor: number;
  orders: number;
  earnedInrMinor: number;
};

export async function loadResaleLinks(input: {
  ambassadorId: string;
  commissionBps: number;
  maxMarginBps: number;
}): Promise<ResaleLinkRow[]> {
  const rows = await db
    .select({
      id: resaleLinks.id,
      code: resaleLinks.code,
      active: resaleLinks.active,
      note: resaleLinks.note,
      viewCount: resaleLinks.viewCount,
      marginInrMinor: resaleLinks.marginInrMinor,
      productId: products.id,
      productSlug: products.slug,
      productTitle: products.titleEn,
      productStatus: products.status,
      basePriceInr: products.basePriceInr,
      sellerPriceInr: products.sellerPriceInr,
    })
    .from(resaleLinks)
    .innerJoin(products, eq(products.id, resaleLinks.productId))
    .where(eq(resaleLinks.ambassadorId, input.ambassadorId))
    .orderBy(desc(resaleLinks.updatedAt));
  if (rows.length === 0) return [];
  const linkIds = rows.map((r) => r.id);
  const [photos, perLink] = await Promise.all([
    primaryPhotos(rows.map((r) => r.productId)),
    db
      .select({
        linkId: ambassadorEarnings.resaleLinkId,
        orders: sql<number>`COUNT(DISTINCT ${ambassadorEarnings.orderId})::int`,
        earned: sql<number>`COALESCE(SUM(${ambassadorEarnings.amountInrMinor}), 0)::bigint`,
      })
      .from(ambassadorEarnings)
      .where(
        and(
          inArray(ambassadorEarnings.resaleLinkId, linkIds),
          ne(ambassadorEarnings.status, "reversed"),
        ),
      )
      .groupBy(ambassadorEarnings.resaleLinkId),
  ]);
  const statsByLink = new Map(perLink.map((p) => [p.linkId, p]));
  return rows.map((r) => {
    const list = r.basePriceInr ?? 0;
    const stats = statsByLink.get(r.id);
    return {
      id: r.id,
      code: r.code,
      active: r.active,
      note: r.note,
      viewCount: r.viewCount,
      productId: r.productId,
      productSlug: r.productSlug ?? "",
      productTitle: r.productTitle,
      productStatus: r.productStatus,
      photoUrl: photos.get(r.productId) ?? null,
      listPriceInrMinor: list,
      marginInrMinor: r.marginInrMinor,
      effectiveMarginInrMinor: effectiveResaleMargin({
        marginInrMinor: r.marginInrMinor,
        listUnitInrMinor: list,
        maxMarginBps: input.maxMarginBps,
      }),
      earnPerUnitInrMinor: earningsPerUnit(
        effectiveSellerPrice(r.sellerPriceInr, r.basePriceInr) ?? 0,
        input.commissionBps,
      ),
      orders: Number(stats?.orders ?? 0),
      earnedInrMinor: Number(stats?.earned ?? 0),
    };
  });
}

/** Admin list: every ambassador with headline numbers. */
export async function loadAmbassadorDirectory(filter: { status?: string; q?: string }) {
  const conditions = [];
  if (filter.status && filter.status !== "all") {
    conditions.push(
      eq(ambassadors.status, filter.status as "pending" | "active" | "paused" | "rejected"),
    );
  }
  if (filter.q?.trim()) {
    const like = `%${filter.q.trim().replace(/[%_]/g, "")}%`;
    conditions.push(or(ilike(ambassadors.displayName, like), ilike(ambassadors.code, like)));
  }
  const rows = await db
    .select({
      id: ambassadors.id,
      code: ambassadors.code,
      displayName: ambassadors.displayName,
      status: ambassadors.status,
      countryCode: ambassadors.countryCode,
      channels: ambassadors.channels,
      audienceSize: ambassadors.audienceSize,
      createdAt: ambassadors.createdAt,
      approvedAt: ambassadors.approvedAt,
      commissionBpsOverride: ambassadors.commissionBpsOverride,
      earned: sql<number>`COALESCE((SELECT SUM(e.amount_inr_minor) FROM ambassador_earnings e WHERE e.ambassador_id = ${ambassadors.id} AND e.status <> 'reversed'), 0)::bigint`,
      available: sql<number>`COALESCE((SELECT SUM(e.amount_inr_minor) FROM ambassador_earnings e WHERE e.ambassador_id = ${ambassadors.id} AND e.status = 'approved' AND e.payout_id IS NULL), 0)::bigint`,
      orders: sql<number>`(SELECT COUNT(DISTINCT e.order_id) FROM ambassador_earnings e WHERE e.ambassador_id = ${ambassadors.id} AND e.status <> 'reversed')::int`,
      clicks: sql<number>`(SELECT COUNT(*) FROM ambassador_clicks c WHERE c.ambassador_id = ${ambassadors.id})::int`,
    })
    .from(ambassadors)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(ambassadors.createdAt))
    .limit(300);
  return rows.map((r) => ({
    ...r,
    earned: Number(r.earned),
    available: Number(r.available),
    orders: Number(r.orders),
    clicks: Number(r.clicks),
  }));
}
