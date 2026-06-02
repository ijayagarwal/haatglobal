/**
 * rfq_quotes — seller quote responses to RFQs. Build Spec §14.5, Plan P5.C026.
 *
 * One row per (rfq, seller) submission. The seller's quote form
 * (P5.C031-035) captures the per-line numbers; this table stores
 * them + the lifecycle state.
 *
 * `aiRankScore` is the relevance score the matcher (P5.C027)
 * assigned at match-time — used to render the "Best match" indigo
 * ribbon on the buyer's quote comparison page (P5.C036-040). NULL
 * for quotes submitted before the matcher ranked the cohort (the
 * matcher writes it at invite time + the seller's row picks it up
 * when they actually quote).
 *
 * Lifecycle:
 *   invited     — matcher tagged this seller; awaiting their quote
 *   submitted   — seller posted a quote; visible to buyer
 *   countered   — buyer countered (one round only per spec)
 *   accepted    — buyer accepted; locks contract flow
 *   declined    — buyer declined (sometimes implicitly by accepting
 *                 another quote)
 *   withdrawn   — seller pulled their quote pre-decision
 *   expired     — RFQ closesAt elapsed without a decision
 */

import { relations } from "drizzle-orm";
import {
  bigint,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { rfqs } from "./rfqs";
import { sellers } from "./sellers";

export const rfqQuoteStatusEnum = pgEnum("rfq_quote_status", [
  "invited",
  "submitted",
  "countered",
  "accepted",
  "declined",
  "withdrawn",
  "expired",
]);

export const rfqQuotes = pgTable(
  "rfq_quotes",
  {
    id: primaryId(),

    rfqId: uuid("rfq_id")
      .notNull()
      .references(() => rfqs.id, { onDelete: "cascade" }),
    sellerId: uuid("seller_id")
      .notNull()
      .references(() => sellers.id, { onDelete: "cascade" }),

    status: rfqQuoteStatusEnum("status").notNull().default("invited"),

    /** AI relevance score 0-1 from the matcher; populated at invite
     *  time, also surfaced on the comparison card's "Best match"
     *  ribbon. */
    aiRankScore: doublePrecision("ai_rank_score"),

    // ---------------- Seller's numbers (filled when status='submitted') ----------------
    /** Per-unit USD price the seller's quoting. Minor units. */
    unitPriceUsdMinor: bigint("unit_price_usd_minor", { mode: "number" }),
    /** Minimum order quantity for this price. */
    moq: integer("moq"),
    /** Lead time in days from order to ship-out. */
    leadTimeDays: integer("lead_time_days"),
    /** Validity of this quote in days from submission. */
    validityDays: integer("validity_days"),
    /** Payment terms the seller will accept (intersection with
     *  the RFQ's paymentTerms is the negotiation surface). */
    paymentTerms: jsonb("payment_terms").$type<string[]>().notNull().default([]),
    /** Seller's free-form notes + attachments references. */
    notes: text("notes"),
    /** Public URLs of factory / certificate photos the seller
     *  attached to bolster the quote. */
    attachmentUrls: jsonb("attachment_urls").$type<string[]>().notNull().default([]),
    /** Subset of the RFQ's required certifications the seller
     *  claims to hold. Drives the buyer's "Meets all certs" filter
     *  + the "✓ X/Y certs" counter on the comparison card. The
     *  seller picks from the RFQ's requested list — the comparison
     *  page reads from RFQ + this column to render coverage. */
    certificationsHeld: jsonb("certifications_held").$type<string[]>().notNull().default([]),

    /** Buyer's counter-offer on this quote. One round only per spec
     *  §9.2 — once set, status flips to 'countered' and the seller's
     *  next move is either a fresh submission (overwrites the
     *  seller's numbers + clears the counter so the round is closed)
     *  or withdrawing. Presence is checked at counterQuote action
     *  time so the buyer can't fire two counters. */
    counterOffer: jsonb("counter_offer").$type<{
      unitPriceUsdMinor?: number;
      leadTimeDays?: number;
      paymentTerms?: string[];
      notes?: string;
      at: string; // ISO timestamp
    } | null>(),

    /** When the seller submitted the quote (status moved invited →
     *  submitted). */
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    /** When the buyer accepted (status → accepted). */
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    /** When the buyer declined or another quote was accepted. */
    decidedAt: timestamp("decided_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    index("rfq_quotes_rfq_idx").on(t.rfqId),
    index("rfq_quotes_seller_idx").on(t.sellerId),
    index("rfq_quotes_status_idx").on(t.status),
    // One quote per (RFQ, seller). Resubmit is an edit.
    uniqueIndex("rfq_quotes_rfq_seller_unq").on(t.rfqId, t.sellerId),
  ],
);

export const rfqQuotesRelations = relations(rfqQuotes, ({ one }) => ({
  rfq: one(rfqs, { fields: [rfqQuotes.rfqId], references: [rfqs.id] }),
  seller: one(sellers, { fields: [rfqQuotes.sellerId], references: [sellers.id] }),
}));

export type RfqQuote = typeof rfqQuotes.$inferSelect;
export type NewRfqQuote = typeof rfqQuotes.$inferInsert;
