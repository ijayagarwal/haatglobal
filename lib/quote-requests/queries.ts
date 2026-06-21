import "server-only";

/**
 * Read models for the per-product RFQ inboxes — seller side + buyer side.
 */

import { aliasedTable, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { productQuoteRequests, products, sellers, users } from "@/lib/db/schema";

export type QuoteRequestStatus = "open" | "responded" | "declined";

export type SellerQuoteRequestRow = {
  id: string;
  quantity: number;
  note: string | null;
  status: QuoteRequestStatus;
  createdAt: Date;
  respondedAt: Date | null;
  sellerResponseNote: string | null;
  sellerQuotedUnitPriceInr: number | null;
  sellerLeadTimeDays: number | null;
  productTitle: string;
  productSlug: string | null;
  buyerName: string | null;
  buyerKind: "individual" | "business" | null;
};

export async function listQuoteRequestsForSeller(
  sellerId: string,
): Promise<SellerQuoteRequestRow[]> {
  return db
    .select({
      id: productQuoteRequests.id,
      quantity: productQuoteRequests.quantity,
      note: productQuoteRequests.note,
      status: productQuoteRequests.status,
      createdAt: productQuoteRequests.createdAt,
      respondedAt: productQuoteRequests.respondedAt,
      sellerResponseNote: productQuoteRequests.sellerResponseNote,
      sellerQuotedUnitPriceInr: productQuoteRequests.sellerQuotedUnitPriceInr,
      sellerLeadTimeDays: productQuoteRequests.sellerLeadTimeDays,
      productTitle: products.titleEn,
      productSlug: products.slug,
      buyerName: users.name,
      buyerKind: users.buyerKind,
    })
    .from(productQuoteRequests)
    .innerJoin(products, eq(products.id, productQuoteRequests.productId))
    .leftJoin(users, eq(users.id, productQuoteRequests.buyerUserId))
    .where(eq(productQuoteRequests.sellerId, sellerId))
    .orderBy(desc(productQuoteRequests.createdAt));
}

export type BuyerQuoteRequestRow = {
  id: string;
  quantity: number;
  note: string | null;
  status: QuoteRequestStatus;
  createdAt: Date;
  respondedAt: Date | null;
  sellerResponseNote: string | null;
  sellerQuotedUnitPriceInr: number | null;
  sellerLeadTimeDays: number | null;
  productTitle: string;
  productSlug: string | null;
  sellerName: string | null;
};

export async function listQuoteRequestsForBuyer(userId: string): Promise<BuyerQuoteRequestRow[]> {
  // The seller's display name comes from their owning user; fall back to the
  // business name.
  const sellerUser = aliasedTable(users, "seller_user");
  return db
    .select({
      id: productQuoteRequests.id,
      quantity: productQuoteRequests.quantity,
      note: productQuoteRequests.note,
      status: productQuoteRequests.status,
      createdAt: productQuoteRequests.createdAt,
      respondedAt: productQuoteRequests.respondedAt,
      sellerResponseNote: productQuoteRequests.sellerResponseNote,
      sellerQuotedUnitPriceInr: productQuoteRequests.sellerQuotedUnitPriceInr,
      sellerLeadTimeDays: productQuoteRequests.sellerLeadTimeDays,
      productTitle: products.titleEn,
      productSlug: products.slug,
      sellerName: sellers.businessName,
      sellerUserName: sellerUser.name,
    })
    .from(productQuoteRequests)
    .innerJoin(products, eq(products.id, productQuoteRequests.productId))
    .innerJoin(sellers, eq(sellers.id, productQuoteRequests.sellerId))
    .leftJoin(sellerUser, eq(sellerUser.id, sellers.userId))
    .where(eq(productQuoteRequests.buyerUserId, userId))
    .orderBy(desc(productQuoteRequests.createdAt))
    .then((rows) =>
      rows.map((r) => ({
        id: r.id,
        quantity: r.quantity,
        note: r.note,
        status: r.status,
        createdAt: r.createdAt,
        respondedAt: r.respondedAt,
        sellerResponseNote: r.sellerResponseNote,
        sellerQuotedUnitPriceInr: r.sellerQuotedUnitPriceInr,
        sellerLeadTimeDays: r.sellerLeadTimeDays,
        productTitle: r.productTitle,
        productSlug: r.productSlug,
        sellerName: r.sellerUserName ?? r.sellerName,
      })),
    );
}
