/**
 * escrow_holds — funds held against an order, per seller (Build Spec §14.6).
 *
 * Each order's per-seller bundle gets one hold. The buyer's payment lands
 * here in BUYER currency at order time; the Phase 4 escrow release job
 * (P4.C016-020) flips status → released when (delivered + 7d) passes, and
 * the payout job converts the (now-released) amount to INR at *current*
 * FX for the seller's settlement. Refunds flip status → refunded and
 * dispatch the payment-provider refund.
 *
 * At MVP everything stays `held` — the lifecycle wires in Phase 4. The
 * row exists today so the order-create transaction has the right shape
 * and the seller dashboard can read "pending escrow" totals honestly.
 */

import { relations } from "drizzle-orm";
import { bigint, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { escrowStatusEnum, primaryId, timestamps } from "./_shared";
import { orders } from "./orders";
import { payouts } from "./payouts";
import { sellers } from "./sellers";

export const escrowHolds = pgTable(
  "escrow_holds",
  {
    id: primaryId(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    sellerId: uuid("seller_id").references(() => sellers.id, { onDelete: "set null" }),

    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),

    status: escrowStatusEnum("status").notNull().default("held"),

    heldAt: timestamp("held_at", { withTimezone: true }).defaultNow().notNull(),
    /** Set after `shipments.deliveredAt + 7d`; null until then. */
    releaseAt: timestamp("release_at", { withTimezone: true }),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),

    /**
     * Payout that consumed this hold. NULL means "released but not yet
     * paid out" — the batched payout cron (P4.C023) picks exactly that
     * set up + bundles per seller. After a payout flips to `paid`, the
     * hold's amount counts toward the seller's lifetime GMV.
     */
    payoutId: uuid("payout_id").references(() => payouts.id, {
      onDelete: "set null",
    }),

    ...timestamps,
  },
  (t) => [
    index("escrow_holds_order_idx").on(t.orderId),
    index("escrow_holds_seller_idx").on(t.sellerId),
    index("escrow_holds_status_idx").on(t.status),
    index("escrow_holds_payout_idx").on(t.payoutId),
  ],
);

export const escrowHoldsRelations = relations(escrowHolds, ({ one }) => ({
  order: one(orders, { fields: [escrowHolds.orderId], references: [orders.id] }),
  seller: one(sellers, { fields: [escrowHolds.sellerId], references: [sellers.id] }),
  payout: one(payouts, { fields: [escrowHolds.payoutId], references: [payouts.id] }),
}));

export type EscrowHold = typeof escrowHolds.$inferSelect;
export type NewEscrowHold = typeof escrowHolds.$inferInsert;
