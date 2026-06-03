/**
 * rfqs — buyer Request-For-Quote submissions. Build Spec §14.5, Plan P5.C021-025.
 *
 * One row per RFQ. The submission form (P5.C022-024) captures:
 *
 *   • Section 1 — what you need: categorySlug + free-form specs +
 *     reference images + materials array
 *   • Section 2 — how much, by when: quantity + targetUnitPriceUsd +
 *     deadline (date) + destinationCountry
 *   • Section 3 — requirements: certifications array (ISO 9001 /
 *     FSSAI / APEDA / BIS / Fair Trade / Organic / OEKO-TEX),
 *     paymentTerms array, sampleRequested toggle
 *
 * Lifecycle (full state machine lands in P5.C026-040):
 *   draft     → buyer is editing (we don't expose this state today;
 *               every submit creates a row at `open` directly)
 *   open      → matched + sent to top-10 trade-tier sellers
 *   awarded   → buyer accepted a quote → contract + sample flow
 *   closed    → window elapsed (closes_at) with no award
 *   cancelled → buyer pulled it
 *
 * `matchedSellerIds` is denormalised at match time so the buyer's
 * "received quotes" UI doesn't need a separate matches table to
 * count who got it.
 *
 * `closesAt` defaults to now + 48h per Build Spec §9.2.
 */

import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { b2bProfiles } from "./b2b-profiles";
import { users } from "./users";

export const rfqStatusEnum = pgEnum("rfq_status", ["open", "awarded", "closed", "cancelled"]);

/** Quantity bands for the slug-friendly group label on the matcher's
 *  dashboard. Matches B2BSourcingInterests.typicalQuantityBand. */
export const rfqQuantityBandEnum = pgEnum("rfq_quantity_band", [
  "small",
  "medium",
  "large",
  "container",
]);

export const rfqs = pgTable(
  "rfqs",
  {
    id: primaryId(),

    /** RFQ submitter — denormalised both userId AND b2b_profile id
     *  so we can scope queries by either + so an admin viewing the
     *  RFQ doesn't need a join to surface the buyer identity. */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "set null" }),
    b2bProfileId: uuid("b2b_profile_id")
      .notNull()
      .references(() => b2bProfiles.id, { onDelete: "cascade" }),

    // ---------------- Section 1 — what you need ----------------
    /** Slug into the curated categories taxonomy. */
    categorySlug: text("category_slug").notNull(),
    /** Free-form specs (materials, sizes, finish, etc.). */
    specs: text("specs").notNull(),
    /** Public-URL reference images the buyer pasted (Supabase
     *  Storage signed-upload at MVP). */
    referenceImageUrls: jsonb("reference_image_urls").$type<string[]>().notNull().default([]),
    /** Material chips picked from the form. */
    materials: jsonb("materials").$type<string[]>().notNull().default([]),

    // ---------------- Section 2 — how much, by when ----------------
    quantity: integer("quantity").notNull(),
    quantityBand: rfqQuantityBandEnum("quantity_band").notNull(),
    /** Target unit price in USD minor units (cents). Optional; some
     *  buyers want sellers to come back with a number first. */
    targetUnitPriceUsdMinor: bigint("target_unit_price_usd_minor", { mode: "number" }),
    /** Buyer-side deadline date — when they need to start receiving
     *  goods. Stored as date (no time). */
    deadline: timestamp("deadline", { withTimezone: true }),
    /** ISO-3166 alpha-2 of the buyer's destination country. */
    destinationCountry: text("destination_country").notNull(),

    // ---------------- Section 3 — requirements ----------------
    certifications: jsonb("certifications").$type<string[]>().notNull().default([]),
    /** Acceptable payment terms (LC / NET30 / NET60 / 30_70 / 50_50). */
    paymentTerms: jsonb("payment_terms").$type<string[]>().notNull().default([]),
    /** Buyer wants a $1 sample before committing. */
    sampleRequested: boolean("sample_requested").notNull().default(false),

    // ---------------- Lifecycle ----------------
    status: rfqStatusEnum("status").notNull().default("open"),
    /** Auto-close timestamp (default: createdAt + 48h). */
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    /** Top-N matched seller ids — denormalised for fast read. */
    matchedSellerIds: jsonb("matched_seller_ids").$type<string[]>().notNull().default([]),

    /** Set when the buyer accepts a winning quote. FK to the
     *  rfq_quotes row added in P5.C026-030. Stored as a plain uuid
     *  for now to avoid a forward-FK at this stretch boundary. */
    awardedQuoteId: uuid("awarded_quote_id"),
    awardedAt: timestamp("awarded_at", { withTimezone: true }),

    // Admin oversight flag (P6.C008). When set, the RFQ is hidden
    // from the buyer's outgoing list + the matcher silently drops
    // any subsequent invite cycles. Sellers who already received
    // the invite see the original RFQ — no retroactive censoring.
    flaggedAt: timestamp("flagged_at", { withTimezone: true }),
    flaggedReason: text("flagged_reason"),
    flaggedByUserId: uuid("flagged_by_user_id"),

    ...timestamps,
  },
  (t) => [
    index("rfqs_user_idx").on(t.userId),
    index("rfqs_profile_idx").on(t.b2bProfileId),
    index("rfqs_status_idx").on(t.status),
    index("rfqs_category_idx").on(t.categorySlug),
    index("rfqs_closes_at_idx").on(t.closesAt),
  ],
);

export const rfqsRelations = relations(rfqs, ({ one }) => ({
  user: one(users, { fields: [rfqs.userId], references: [users.id] }),
  b2bProfile: one(b2bProfiles, {
    fields: [rfqs.b2bProfileId],
    references: [b2bProfiles.id],
  }),
}));

export type Rfq = typeof rfqs.$inferSelect;
export type NewRfq = typeof rfqs.$inferInsert;
