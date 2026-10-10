/**
 * payouts — one row per seller batched payout (Build Spec §14.6 / Plan P4.C021-025).
 *
 * Daily cron (P4.C023) groups released escrow_holds by seller, sums per
 * buyer-currency, converts to INR via current FX, and creates one
 * payout row per seller. The provider call (RazorpayXPayoutProvider)
 * runs after the row exists so we have an idempotency anchor for
 * retries — the cron is safe to re-run because the WHERE clause that
 * selects holds excludes anything already in a scheduled/processing/
 * paid payout.
 *
 * The held-currency breakdown + FX snapshot live in jsonb so we can
 * always reconstruct WHY the seller got the INR amount they did. FIRC
 * (Foreign Inward Remittance Certificate) PDFs read from the snapshot
 * directly — no recomputation, no drift.
 *
 * `holdIds` is the list of escrow_hold ids consumed; the foreign key
 * lives on escrow_holds.payout_id (added in this stretch) so the
 * "which payout paid this hold" question is a single index lookup.
 */

import { relations } from "drizzle-orm";
import { bigint, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { payoutStatusEnum, primaryId, timestamps } from "./_shared";
import { sellers } from "./sellers";
import { users } from "./users";

/**
 * Per-currency breakdown of the held amounts that fed into this
 * payout. Used by the FIRC PDF + the seller dashboard's "earned in
 * USD / EUR / etc." line.
 */
export type PayoutSourceBreakdown = Array<{
  currency: string;
  amountMinor: number;
  // FX rate snapshot used to convert this currency to INR for the
  // payout. Stored alongside so the FIRC stays reproducible even if
  // the FX cache rolls over.
  inrPerUnit: number;
  // Converted INR amount in paise for this slice. Sum across slices
  // matches `amountInrMinor` to the rupee.
  inrMinor: number;
}>;

export const payouts = pgTable(
  "payouts",
  {
    id: primaryId(),
    sellerId: uuid("seller_id")
      .notNull()
      .references(() => sellers.id, { onDelete: "set null" }),

    // INR total — the amount the seller actually receives.
    amountInrMinor: bigint("amount_inr_minor", { mode: "number" }).notNull(),
    // Per-source-currency breakdown + FX snapshot.
    sourceBreakdown: jsonb("source_breakdown").$type<PayoutSourceBreakdown>().notNull(),
    // List of escrow_hold ids consumed. Cross-referenced by
    // escrow_holds.payout_id; this column is redundant for cheap
    // batch-introspection without a join.
    holdIds: jsonb("hold_ids").$type<string[]>().notNull(),

    status: payoutStatusEnum("status").notNull().default("scheduled"),

    // Provider seam — same shape RazorpayX, Wise, etc. honour. "manual" is a
    // transfer an admin made from the bank and recorded here with its UTR.
    paymentProvider: text("payment_provider").notNull(), // mock | razorpayx | manual
    providerPayoutId: text("provider_payout_id"), // RazorpayX's "pout_..." id
    providerBatchId: text("provider_batch_id"),
    // UTR (Unique Transaction Reference) — issued by the destination
    // bank once the NEFT/RTGS clears. Visible to the seller as the
    // "this is your bank reference" id; also embedded in the FIRC PDF.
    utr: text("utr"),
    failureReason: text("failure_reason"),

    // FIRC PDF — generated on first `paid` flip, stored at Supabase
    // Storage under the seller's namespace. Mock at MVP; real FIRC
    // ingestion from the PA-CB partner lands in P6.
    fircUrl: text("firc_url"),

    /** Admin who created / recorded the payout (manual or "pay now"). NULL
     *  for payouts the scheduled batch created on its own. */
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** Free-text note for ops (e.g. "paid via HDFC NEFT bulk file #12"). */
    notes: text("notes"),

    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).defaultNow().notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    failedAt: timestamp("failed_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    index("payouts_seller_idx").on(t.sellerId),
    index("payouts_status_idx").on(t.status),
    index("payouts_scheduled_idx").on(t.scheduledAt),
    index("payouts_provider_payout_idx").on(t.providerPayoutId),
  ],
);

export const payoutsRelations = relations(payouts, ({ one }) => ({
  seller: one(sellers, { fields: [payouts.sellerId], references: [sellers.id] }),
}));

export type Payout = typeof payouts.$inferSelect;
export type NewPayout = typeof payouts.$inferInsert;
