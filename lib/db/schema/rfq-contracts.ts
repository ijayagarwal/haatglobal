/**
 * rfq_contracts — Plan P5.C042.
 *
 * One row per accepted RFQ quote. Snapshots the deal terms at
 * accept-time so subsequent edits to the underlying quote don't
 * mutate the contract. Stores buyer + seller e-signature metadata
 * (typed name + timestamp + IP) — Build Spec §9.3's "DocuSign-lite".
 *
 * The PDF lives in Supabase Storage `docs` bucket (private; same
 * pattern as customs docs P4.C053). The buyer signs at accept-time;
 * the seller signs on first opening the contract from their dashboard
 * (P5.C051+).
 */

import { relations } from "drizzle-orm";
import { bigint, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { b2bProfiles } from "./b2b-profiles";
import { rfqQuotes } from "./rfq-quotes";
import { rfqs } from "./rfqs";
import { sellers } from "./sellers";

export const rfqContracts = pgTable("rfq_contracts", {
  id: primaryId(),

  rfqId: uuid("rfq_id")
    .notNull()
    .unique()
    .references(() => rfqs.id, { onDelete: "cascade" }),
  quoteId: uuid("quote_id")
    .notNull()
    .unique()
    .references(() => rfqQuotes.id, { onDelete: "cascade" }),
  sellerId: uuid("seller_id")
    .notNull()
    .references(() => sellers.id, { onDelete: "cascade" }),
  b2bProfileId: uuid("b2b_profile_id")
    .notNull()
    .references(() => b2bProfiles.id, { onDelete: "cascade" }),

  /** Snapshotted contract terms at accept-time. */
  unitPriceUsdMinor: bigint("unit_price_usd_minor", { mode: "number" }).notNull(),
  quantity: integer("quantity").notNull(),
  totalUsdMinor: bigint("total_usd_minor", { mode: "number" }).notNull(),
  leadTimeDays: integer("lead_time_days").notNull(),
  paymentTerms: jsonb("payment_terms").$type<string[]>().notNull().default([]),

  /** Typed-name e-signatures + their forensic metadata. */
  buyerSignatureName: text("buyer_signature_name").notNull(),
  buyerSignatureAt: timestamp("buyer_signature_at", { withTimezone: true }).notNull(),
  buyerSignatureIp: text("buyer_signature_ip"),

  sellerSignatureName: text("seller_signature_name"),
  sellerSignatureAt: timestamp("seller_signature_at", { withTimezone: true }),
  sellerSignatureIp: text("seller_signature_ip"),

  /** Storage path of the rendered contract PDF. NULL while the
   *  render is queued; populated by the post-accept side effect. */
  pdfStoragePath: text("pdf_storage_path"),

  ...timestamps,
});

export const rfqContractsRelations = relations(rfqContracts, ({ one }) => ({
  rfq: one(rfqs, { fields: [rfqContracts.rfqId], references: [rfqs.id] }),
  quote: one(rfqQuotes, { fields: [rfqContracts.quoteId], references: [rfqQuotes.id] }),
  seller: one(sellers, { fields: [rfqContracts.sellerId], references: [sellers.id] }),
  b2bProfile: one(b2bProfiles, {
    fields: [rfqContracts.b2bProfileId],
    references: [b2bProfiles.id],
  }),
}));

export type RfqContract = typeof rfqContracts.$inferSelect;
export type NewRfqContract = typeof rfqContracts.$inferInsert;
