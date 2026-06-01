/**
 * tax_ledger — GST Tax-Collected-at-Source ledger. Plan P4.C076.
 *
 * Build Spec §16.2 / GST CGST Act §52 + Notification 52/2018:
 *   E-commerce operators must collect 1% TCS on the net taxable
 *   value of each intra-state INR-settled supply made via the
 *   marketplace, and remit it to GoI by the 10th of the following
 *   month via Form GSTR-8.
 *
 * One row per (order, seller) — same granularity as escrow_holds.
 * `taxableInrMinor` is the per-seller bundle's INR subtotal (gross,
 * pre-haat-fee); `tcsInrMinor` is 1% of that, ceiling-rounded so we
 * never under-collect.
 *
 * Population: written transactionally from `createOrder` for every
 * INR-settled order. Buyer-currency orders flow through their own FX
 * conversion at order time; the INR-equivalent is what GoI cares
 * about, so we record the converted INR figure (lib/tax/tcs.ts).
 *
 * GSTR-8 export (P4.C077) reads from this table directly; no
 * recomputation, no drift.
 */

import { relations } from "drizzle-orm";
import { bigint, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { orders } from "./orders";
import { sellers } from "./sellers";

export const taxLedger = pgTable(
  "tax_ledger",
  {
    id: primaryId(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    sellerId: uuid("seller_id").references(() => sellers.id, { onDelete: "set null" }),

    /** Net taxable supply value in INR minor units. Excludes haat
     *  commission, shipping, and customs duty (per the §52 contract,
     *  TCS is on the supply value before fees + outward costs). */
    taxableInrMinor: bigint("taxable_inr_minor", { mode: "number" }).notNull(),
    /** 1% of taxableInrMinor, ceiling-rounded. */
    tcsInrMinor: bigint("tcs_inr_minor", { mode: "number" }).notNull(),
    /** Seller's GSTIN at the time of the supply — copied from
     *  sellers.gstNumber for stable GSTR-8 reporting even after a
     *  seller updates their record. NULL means the seller wasn't
     *  GST-registered; TCS still accrues against haat's GSTIN. */
    sellerGstinSnapshot: text("seller_gstin_snapshot"),

    /** When the TCS was accrued (= order.placedAt). */
    accruedAt: timestamp("accrued_at", { withTimezone: true }).defaultNow().notNull(),

    /** When the TCS was remitted to GoI via the monthly GSTR-8
     *  filing. NULL until ops files the return — kept for audit. */
    remittedAt: timestamp("remitted_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    index("tax_ledger_order_idx").on(t.orderId),
    index("tax_ledger_seller_idx").on(t.sellerId),
    index("tax_ledger_accrued_idx").on(t.accruedAt),
  ],
);

export const taxLedgerRelations = relations(taxLedger, ({ one }) => ({
  order: one(orders, { fields: [taxLedger.orderId], references: [orders.id] }),
  seller: one(sellers, { fields: [taxLedger.sellerId], references: [sellers.id] }),
}));

export type TaxLedgerEntry = typeof taxLedger.$inferSelect;
export type NewTaxLedgerEntry = typeof taxLedger.$inferInsert;
