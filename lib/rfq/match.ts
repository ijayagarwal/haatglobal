import "server-only";

/**
 * RFQ matching engine — Plan P5.C027-029.
 *
 * Three steps:
 *   1. Pull trade-tier sellers who have at least one published
 *      product in the RFQ's category AND ship to the destination.
 *      This is a single SQL with a denormalised count.
 *   2. Apply the deterministic pre-AI ranker + shortlist to
 *      SHORTLIST_SIZE.
 *   3. Ask Claude (fast tier — Haiku 4.5) to rank the shortlist
 *      against the RFQ specs. Take the top INVITE_COUNT.
 *
 * For each invitee we:
 *   • Insert an `rfq_quotes` row at status='invited' with
 *     aiRankScore populated.
 *   • Email the seller a templated invite (P5.C028).
 *
 * The RFQ row's matchedSellerIds is updated to the picked list so
 * the buyer's dashboard can render counts without a join.
 *
 * Failure mode: if Claude is unavailable, fall through to the
 * deterministic ranker and use its top INVITE_COUNT — no RFQ ever
 * sits unmatched because the AI hiccupped.
 */

import { and, eq, inArray, max, sql } from "drizzle-orm";
import { getLlmProvider } from "@/lib/ai";
import { db } from "@/lib/db/client";
import { categories, products, type Rfq, rfqQuotes, rfqs, sellers, users } from "@/lib/db/schema";
import { sendSellerRfqInviteEmail } from "@/lib/email/senders";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import {
  type AiRankResult,
  aiRankResultSchema,
  filterRuleBased,
  INVITE_COUNT,
  pickInvitees,
  type SellerCandidate,
  shortlistForAi,
} from "./match-types";

const SELLER_RFQ_INVITE_SYSTEM = `You are haat's RFQ matching assistant.

Given a buyer's RFQ specs + a shortlist of trade-tier sellers, score each seller 0-1 on how well their catalogue + track record matches THIS specific request.

Consider:
- depth of matching catalogue (the count we hand you)
- avg rating + order volume (proxies for execution quality)
- recency of last listing (active sellers vs ghosts)
- the RFQ's certifications + materials + quantity band as a fit signal

Return one entry per seller in the shortlist (you may skip sellers you'd score 0). Include brief reasoning ≤200 chars, PII-safe.

Score 1.0 only for sellers you are sure are the right fit. 0.6+ for strong matches. Below 0.3 means weak — don't invite.`;

export type MatchResult = {
  rfqId: string;
  candidateCount: number;
  shortlistCount: number;
  invited: number;
};

export async function matchRfq(rfqId: string): Promise<MatchResult> {
  const [rfq] = await db.select().from(rfqs).where(eq(rfqs.id, rfqId)).limit(1);
  if (!rfq) {
    throw new Error(`matchRfq: rfq ${rfqId} not found`);
  }

  // Admin flag (P6.C008): flagged RFQs silently skip the matcher.
  // Sellers already invited keep their original visibility — no
  // retroactive censoring.
  if (rfq.flaggedAt) {
    log.info({ rfqId }, "rfq matcher skipped — admin flag");
    return { rfqId, candidateCount: 0, shortlistCount: 0, invited: 0 };
  }

  // 1. Pull candidates: trade-tier sellers with ≥1 published
  //    product in the RFQ's category, that ship to dest.
  const candidates = await loadCandidates(rfq);

  // 2. Rule-based filter + deterministic shortlist.
  const filtered = filterRuleBased(candidates);
  const shortlist = shortlistForAi(filtered);

  // 3. AI re-rank (with deterministic fallback).
  const ai = await rankWithClaude(rfq, shortlist).catch((err) => {
    captureException(err, { tags: { area: "rfq", action: "ai-rerank" } });
    return null;
  });

  const invitees = ai
    ? pickInvitees(shortlist, ai)
    : shortlist.slice(0, INVITE_COUNT).map((seller) => ({
        seller,
        score: 0.5, // deterministic-fallback mid-score
        reasoning: undefined as string | undefined,
      }));

  if (invitees.length === 0) {
    log.warn(
      { rfqId, candidateCount: candidates.length, shortlistCount: shortlist.length },
      "rfq matcher: no invitees after rerank",
    );
    return {
      rfqId,
      candidateCount: candidates.length,
      shortlistCount: shortlist.length,
      invited: 0,
    };
  }

  // Persist: rfq_quotes rows at status='invited' + denormalise on rfqs.
  const sellerIds = invitees.map((i) => i.seller.sellerId);
  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(rfqQuotes)
        .values(
          invitees.map((i) => ({
            rfqId,
            sellerId: i.seller.sellerId,
            status: "invited" as const,
            aiRankScore: i.score,
          })),
        )
        .onConflictDoNothing();

      await tx.update(rfqs).set({ matchedSellerIds: sellerIds }).where(eq(rfqs.id, rfqId));
    });
  } catch (err) {
    captureException(err, { tags: { area: "rfq", action: "match-persist" } });
    throw err;
  }

  // Notify each seller (fire-and-forget; the orchestrator returns
  // even if some emails fail).
  await notifyInvitedSellers(rfq, sellerIds);

  log.info({ rfqId, invited: invitees.length, candidates: candidates.length }, "rfq matched");

  return {
    rfqId,
    candidateCount: candidates.length,
    shortlistCount: shortlist.length,
    invited: invitees.length,
  };
}

async function loadCandidates(rfq: Rfq): Promise<SellerCandidate[]> {
  // Resolve the RFQ's category id (the schema stores slug; products
  // join via categoryId).
  const [cat] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.slug, rfq.categorySlug))
    .limit(1);
  if (!cat) return [];

  // One SQL: join sellers + their published products in the
  // category that ship to the destination; aggregate per seller.
  // ANY-array-overlap covers the shipToCountryCodes filter without
  // unnesting at the row level.
  const rows = await db
    .select({
      sellerId: sellers.id,
      tier: sellers.tier,
      totalOrders: sellers.totalOrders,
      avgRating: sellers.avgRating,
      matchingProductCount: sql<number>`COUNT(${products.id})::int`,
      lastPublishedAt: max(products.publishedAt),
      // shipsToDestination is "≥1 product whose ship_to includes the dest".
      // We approximate via aggregate `bool_or(ANY(...))`.
      // A listing with no ship-to list ships everywhere haat serves — the
      // list is optional and no seller flow writes it yet.
      shipsToDestination: sql<boolean>`bool_or(
        ${products.shipToCountryCodes} IS NULL
        OR cardinality(${products.shipToCountryCodes}) = 0
        OR ${rfq.destinationCountry} = ANY(${products.shipToCountryCodes})
      )`,
    })
    .from(sellers)
    .innerJoin(products, eq(products.sellerId, sellers.id))
    .where(
      and(
        eq(sellers.tier, "trade"),
        eq(products.categoryId, cat.id),
        eq(products.status, "published"),
      ),
    )
    .groupBy(sellers.id, sellers.tier, sellers.totalOrders, sellers.avgRating);

  const now = Date.now();
  return rows
    .filter((r) => Number(r.matchingProductCount) > 0)
    .map((r) => ({
      sellerId: r.sellerId,
      matchingProductCount: Number(r.matchingProductCount),
      shipsToDestination: r.shipsToDestination === true,
      isTradeTier: r.tier === "trade",
      totalOrders: r.totalOrders,
      avgRating: r.avgRating ?? null,
      daysSinceLastListing: r.lastPublishedAt
        ? Math.floor((now - new Date(r.lastPublishedAt).getTime()) / (24 * 60 * 60 * 1000))
        : null,
    }));
}

async function rankWithClaude(rfq: Rfq, shortlist: SellerCandidate[]): Promise<AiRankResult> {
  if (shortlist.length === 0) {
    return { rankings: [] };
  }
  const llm = getLlmProvider();
  const { data } = await llm.completeJson({
    tier: "fast",
    traceName: "ai.rfq.match",
    system: SELLER_RFQ_INVITE_SYSTEM,
    user: [
      {
        type: "text",
        text: JSON.stringify({
          rfq: {
            specs: rfq.specs,
            quantity: rfq.quantity,
            quantityBand: rfq.quantityBand,
            certifications: rfq.certifications,
            materials: rfq.materials,
            destinationCountry: rfq.destinationCountry,
          },
          shortlist: shortlist.map((s) => ({
            sellerId: s.sellerId,
            matchingProductCount: s.matchingProductCount,
            avgRating: s.avgRating,
            totalOrders: s.totalOrders,
            daysSinceLastListing: s.daysSinceLastListing,
          })),
        }),
      },
    ],
    schema: aiRankResultSchema,
    maxTokens: 2_000,
  });
  return data;
}

async function notifyInvitedSellers(rfq: Rfq, sellerIds: string[]): Promise<void> {
  if (sellerIds.length === 0) return;

  // One round-trip per category lookup, one for the seller-contact
  // join. Both small + bounded.
  const [categoryRow] = await db
    .select({ nameEn: categories.nameEn })
    .from(categories)
    .where(eq(categories.slug, rfq.categorySlug))
    .limit(1);
  const categoryLabel = categoryRow?.nameEn ?? rfq.categorySlug;

  const contactRows = await db
    .select({
      sellerId: sellers.id,
      email: users.email,
      name: users.name,
    })
    .from(sellers)
    .innerJoin(users, eq(users.id, sellers.userId))
    .where(inArray(sellers.id, sellerIds));

  const closesAtLabel = new Date(rfq.closesAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const specsExcerpt = rfq.specs.length > 240 ? `${rfq.specs.slice(0, 240).trimEnd()}…` : rfq.specs;

  await Promise.allSettled(
    contactRows
      .filter((r) => r.email)
      .map((r) =>
        sendSellerRfqInviteEmail({
          to: r.email as string,
          rfqId: rfq.id,
          sellerId: r.sellerId,
          sellerFirstName: firstNameOf(r.name),
          categoryLabel,
          quantity: rfq.quantity,
          destinationCountry: rfq.destinationCountry,
          buyerCountry: rfq.destinationCountry,
          specsExcerpt,
          closesAtLabel,
        }).catch((err) => {
          captureException(err, {
            template: "seller-rfq-invite",
            rfqId: rfq.id,
            sellerId: r.sellerId,
          });
        }),
      ),
  );
}

function firstNameOf(full: string | null): string | null {
  if (!full) return null;
  const [first] = full.trim().split(/\s+/);
  return first ?? null;
}

/** Re-export the pure helpers + types so callers have one import. */
export {
  filterRuleBased,
  INVITE_COUNT,
  pickInvitees,
  preAiRank,
  type SellerCandidate,
  SHORTLIST_SIZE,
  shortlistForAi,
} from "./match-types";
