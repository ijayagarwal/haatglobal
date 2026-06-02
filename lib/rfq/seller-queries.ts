import "server-only";

/**
 * Seller-side RFQ queries — Plan P5.C031-032.
 *
 * The matcher (P5.C027) wrote one `rfq_quotes` row at status='invited'
 * per picked seller, so the seller's incoming list is just
 * `rfq_quotes WHERE seller_id = $ AND status IN (...)` joined back
 * to the rfq row for the spec headline + deadline.
 *
 * Two queries here:
 *   • listInvitedRfqsForSeller — the dashboard list view
 *   • loadRfqForSeller         — the detail page (with quote state)
 *
 * Both scope by the seller's own id so a seller can never see an
 * RFQ they weren't matched to (cross-tenant guard).
 */

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { b2bProfiles, categories, type Rfq, type RfqQuote, rfqQuotes, rfqs } from "@/lib/db/schema";

export type SellerRfqRow = {
  rfqId: string;
  quoteId: string;
  quoteStatus: RfqQuote["status"];
  submittedAt: Date | null;
  aiRankScore: number | null;
  closesAt: Date;
  rfqStatus: Rfq["status"];
  categorySlug: string;
  categoryLabel: string | null;
  quantity: number;
  quantityBand: Rfq["quantityBand"];
  destinationCountry: string;
  buyerCountry: string;
  sampleRequested: boolean;
  specsExcerpt: string;
};

export async function listInvitedRfqsForSeller(sellerId: string): Promise<SellerRfqRow[]> {
  const rows = await db
    .select({
      rfqId: rfqs.id,
      quoteId: rfqQuotes.id,
      quoteStatus: rfqQuotes.status,
      submittedAt: rfqQuotes.submittedAt,
      aiRankScore: rfqQuotes.aiRankScore,
      closesAt: rfqs.closesAt,
      rfqStatus: rfqs.status,
      categorySlug: rfqs.categorySlug,
      categoryLabel: categories.nameEn,
      quantity: rfqs.quantity,
      quantityBand: rfqs.quantityBand,
      destinationCountry: rfqs.destinationCountry,
      buyerCountry: b2bProfiles.country,
      sampleRequested: rfqs.sampleRequested,
      specs: rfqs.specs,
    })
    .from(rfqQuotes)
    .innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId))
    .innerJoin(b2bProfiles, eq(b2bProfiles.id, rfqs.b2bProfileId))
    .leftJoin(categories, eq(categories.slug, rfqs.categorySlug))
    .where(eq(rfqQuotes.sellerId, sellerId))
    .orderBy(desc(rfqs.closesAt));

  return rows.map((r) => ({
    rfqId: r.rfqId,
    quoteId: r.quoteId,
    quoteStatus: r.quoteStatus,
    submittedAt: r.submittedAt,
    aiRankScore: r.aiRankScore,
    closesAt: r.closesAt,
    rfqStatus: r.rfqStatus,
    categorySlug: r.categorySlug,
    categoryLabel: r.categoryLabel,
    quantity: r.quantity,
    quantityBand: r.quantityBand,
    destinationCountry: r.destinationCountry,
    buyerCountry: r.buyerCountry,
    sampleRequested: r.sampleRequested,
    specsExcerpt: r.specs.length > 220 ? `${r.specs.slice(0, 220).trimEnd()}…` : r.specs,
  }));
}

export type SellerRfqDetail = {
  rfq: Rfq;
  quote: RfqQuote;
  categoryLabel: string | null;
  buyer: {
    profileId: string;
    country: string;
    sourcingInterests: typeof b2bProfiles.$inferSelect.sourcingInterests;
    businessEmailVerifiedAt: Date | null;
    onboardingCompletedAt: Date | null;
  };
};

export async function loadRfqForSeller(
  rfqId: string,
  sellerId: string,
): Promise<SellerRfqDetail | null> {
  const [rfqRow] = await db.select().from(rfqs).where(eq(rfqs.id, rfqId)).limit(1);
  if (!rfqRow) return null;

  // Cross-tenant guard: the seller must have a quote row for this
  // RFQ (matcher created it). Without it, no access.
  const [quote] = await db
    .select()
    .from(rfqQuotes)
    .where(and(eq(rfqQuotes.rfqId, rfqId), eq(rfqQuotes.sellerId, sellerId)))
    .limit(1);
  if (!quote) return null;

  const [category] = await db
    .select({ nameEn: categories.nameEn })
    .from(categories)
    .where(eq(categories.slug, rfqRow.categorySlug))
    .limit(1);

  const [buyer] = await db
    .select({
      profileId: b2bProfiles.id,
      country: b2bProfiles.country,
      sourcingInterests: b2bProfiles.sourcingInterests,
      businessEmailVerifiedAt: b2bProfiles.businessEmailVerifiedAt,
      onboardingCompletedAt: b2bProfiles.onboardingCompletedAt,
    })
    .from(b2bProfiles)
    .where(eq(b2bProfiles.id, rfqRow.b2bProfileId))
    .limit(1);

  if (!buyer) return null;

  return {
    rfq: rfqRow,
    quote,
    categoryLabel: category?.nameEn ?? null,
    buyer,
  };
}
