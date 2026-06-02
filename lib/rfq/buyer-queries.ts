import "server-only";

/**
 * Buyer-side RFQ + quotes queries — Plan P5.C036-040.
 *
 * `loadRfqWithQuotesForBuyer` is the comparison page's one-shot
 * query: it returns the RFQ + every submitted quote on it, with
 * the seller identity revealed (sellers are NOT masked to buyers
 * — the buyer needs to evaluate them, masking is one-way).
 *
 * Cross-tenant guard: the RFQ must belong to this buyer's user
 * (rfqs.userId == requesting user). Otherwise we return null.
 */

import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  categories,
  type Rfq,
  type RfqQuote,
  rfqQuotes,
  rfqs,
  sellers,
  users,
} from "@/lib/db/schema";

export type BuyerQuoteRow = {
  quoteId: string;
  sellerId: string;
  sellerBusinessName: string | null;
  sellerCity: string | null;
  sellerState: string | null;
  sellerTier: "new" | "verified" | "trade";
  sellerTotalOrders: number;
  sellerAvgRating: number | null;
  aiRankScore: number | null;
  status: RfqQuote["status"];
  submittedAt: Date | null;
  unitPriceUsdMinor: number | null;
  moq: number | null;
  leadTimeDays: number | null;
  validityDays: number | null;
  paymentTerms: string[];
  certificationsHeld: string[];
  notes: string | null;
  attachmentUrls: string[];
};

export type BuyerRfqDetail = {
  rfq: Rfq;
  categoryLabel: string | null;
  quotes: BuyerQuoteRow[];
};

export async function loadRfqWithQuotesForBuyer(
  rfqId: string,
  buyerUserId: string,
): Promise<BuyerRfqDetail | null> {
  const [rfq] = await db
    .select()
    .from(rfqs)
    .where(and(eq(rfqs.id, rfqId), eq(rfqs.userId, buyerUserId)))
    .limit(1);
  if (!rfq) return null;

  const [category] = await db
    .select({ nameEn: categories.nameEn })
    .from(categories)
    .where(eq(categories.slug, rfq.categorySlug))
    .limit(1);

  // Submitted + countered + accepted quotes are visible to the
  // buyer. Invited (no quote yet) + withdrawn + expired are not.
  const quoteRows = await db
    .select({
      quoteId: rfqQuotes.id,
      sellerId: rfqQuotes.sellerId,
      sellerBusinessName: sellers.businessName,
      sellerCity: sellers.city,
      sellerState: sellers.state,
      sellerTier: sellers.tier,
      sellerTotalOrders: sellers.totalOrders,
      sellerAvgRating: sellers.avgRating,
      sellerUserName: users.name,
      aiRankScore: rfqQuotes.aiRankScore,
      status: rfqQuotes.status,
      submittedAt: rfqQuotes.submittedAt,
      unitPriceUsdMinor: rfqQuotes.unitPriceUsdMinor,
      moq: rfqQuotes.moq,
      leadTimeDays: rfqQuotes.leadTimeDays,
      validityDays: rfqQuotes.validityDays,
      paymentTerms: rfqQuotes.paymentTerms,
      certificationsHeld: rfqQuotes.certificationsHeld,
      notes: rfqQuotes.notes,
      attachmentUrls: rfqQuotes.attachmentUrls,
    })
    .from(rfqQuotes)
    .innerJoin(sellers, eq(sellers.id, rfqQuotes.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(rfqQuotes.rfqId, rfqId), ne(rfqQuotes.status, "invited")))
    .orderBy(desc(rfqQuotes.aiRankScore));

  return {
    rfq,
    categoryLabel: category?.nameEn ?? null,
    quotes: quoteRows.map((r) => ({
      quoteId: r.quoteId,
      sellerId: r.sellerId,
      sellerBusinessName: r.sellerBusinessName ?? r.sellerUserName,
      sellerCity: r.sellerCity,
      sellerState: r.sellerState,
      sellerTier: r.sellerTier,
      sellerTotalOrders: r.sellerTotalOrders,
      sellerAvgRating: r.sellerAvgRating,
      aiRankScore: r.aiRankScore,
      status: r.status,
      submittedAt: r.submittedAt,
      unitPriceUsdMinor: r.unitPriceUsdMinor,
      moq: r.moq,
      leadTimeDays: r.leadTimeDays,
      validityDays: r.validityDays,
      paymentTerms: r.paymentTerms,
      certificationsHeld: r.certificationsHeld,
      notes: r.notes,
      attachmentUrls: r.attachmentUrls,
    })),
  };
}
