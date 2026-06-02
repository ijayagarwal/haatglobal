/**
 * rfq_contract_payments — Plan P5.C056-059.
 *
 * One row per scheduled payment installment on an accepted RFQ
 * contract. The acceptQuote action seeds the rows synchronously
 * based on (totalUsdMinor, paymentTerms):
 *
 *   • Total < $10K  → method 'escrow' (Razorpay International)
 *   • Total ≥ $10K  → method 'wire'   (haat bank wire + UTR confirm)
 *   • LC in terms   → method 'lc'     (regardless of total)
 *
 * Split payment terms drop two rows (30%+70%, 50%+50%); flat terms
 * drop one (100%).
 *
 * Lifecycle:
 *   pending    → no buyer action yet
 *   submitted  → buyer entered UTR / uploaded LC / paid escrow
 *   confirmed  → counterparty confirmed (admin verifies wire,
 *                seller acknowledges LC, escrow webhook auto-confirms)
 *   rejected   → admin / seller bounced the submission
 */

import { relations } from "drizzle-orm";
import {
  bigint,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { rfqContracts } from "./rfq-contracts";

export const contractPaymentMethodEnum = pgEnum("rfq_contract_payment_method", [
  "escrow",
  "wire",
  "lc",
]);

export const contractPaymentStatusEnum = pgEnum("rfq_contract_payment_status", [
  "pending",
  "submitted",
  "confirmed",
  "rejected",
]);

/** Installment role on the contract — for split payments we
 *  track these so the buyer's contract page can render
 *  "Deposit 30%" vs "Final 70%". Single-event payment terms use
 *  'full'. */
export const contractPaymentRoleEnum = pgEnum("rfq_contract_payment_role", [
  "full",
  "deposit",
  "final",
]);

export const rfqContractPayments = pgTable(
  "rfq_contract_payments",
  {
    id: primaryId(),
    contractId: uuid("contract_id")
      .notNull()
      .references(() => rfqContracts.id, { onDelete: "cascade" }),

    method: contractPaymentMethodEnum("method").notNull(),
    role: contractPaymentRoleEnum("role").notNull(),
    status: contractPaymentStatusEnum("status").notNull().default("pending"),

    /** Percentage of the contract total this installment covers
     *  (e.g. 30, 70, 100). Stored as int 1-100 for clean display. */
    percent: integer("percent").notNull(),
    /** Minor units in USD that round to the contract total when
     *  summed across all rows. */
    amountUsdMinor: bigint("amount_usd_minor", { mode: "number" }).notNull(),

    // ---------------- Method-specific evidence ----------------
    /** UTR / bank ref the buyer entered for a wire payment. */
    bankWireUtrRef: text("bank_wire_utr_ref"),
    /** Public URL of the Letter of Credit the buyer uploaded. */
    lcDocumentUrl: text("lc_document_url"),
    /** Razorpay payment intent id when method='escrow'. */
    escrowPaymentIntentId: text("escrow_payment_intent_id"),

    /** Free-form note attached to the most recent state change. */
    notes: text("notes"),

    // ---------------- Lifecycle stamps ----------------
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    rejectedAt: timestamp("rejected_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    index("rfq_contract_payments_contract_idx").on(t.contractId),
    index("rfq_contract_payments_status_idx").on(t.status),
    // One row per (contract, role) — a deposit and a final can
    // coexist, but you can't have two deposits.
    uniqueIndex("rfq_contract_payments_role_unq").on(t.contractId, t.role),
  ],
);

export const rfqContractPaymentsRelations = relations(rfqContractPayments, ({ one }) => ({
  contract: one(rfqContracts, {
    fields: [rfqContractPayments.contractId],
    references: [rfqContracts.id],
  }),
}));

export type RfqContractPayment = typeof rfqContractPayments.$inferSelect;
export type NewRfqContractPayment = typeof rfqContractPayments.$inferInsert;
