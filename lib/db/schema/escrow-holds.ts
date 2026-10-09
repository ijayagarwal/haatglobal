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

    // ---- Settlement snapshot (INR paise), written at order time. ----------
    // The seller is paid in INR exactly what they priced, not a buyer-
    // currency amount re-converted at payout-day FX, so the figures are fixed
    // the moment the order is placed. NULL on holds created before this
    // existed — those settle under the legacy rule (lib/payouts/ledger.ts).
    /** "seller_price" (current model) | NULL (legacy commission model). */
    pricingModel: text("pricing_model"),
    /** Σ seller price × qty for this seller's lines. */
    goodsSellerInrMinor: bigint("goods_seller_inr_minor", { mode: "number" }),
    /** Σ buyer list price × qty — the goods value the buyer paid for. */
    goodsListInrMinor: bigint("goods_list_inr_minor", { mode: "number" }),
    /** Shipping, import duty and destination tax collected for this bundle. */
    shippingInrMinor: bigint("shipping_inr_minor", { mode: "number" }),
    dutyInrMinor: bigint("duty_inr_minor", { mode: "number" }),
    taxInrMinor: bigint("tax_inr_minor", { mode: "number" }),
    /** What this seller is owed for the bundle: goods at their price, plus
     *  logistics pass-through while sellers book their own couriers. */
    sellerPayoutInrMinor: bigint("seller_payout_inr_minor", { mode: "number" }),

    /**
     * Cumulative amount refunded to the buyer from this hold, in the hold's
     * (buyer) currency. A PARTIAL refund — one line of a multi-item bundle,
     * a "keep it" goodwill refund — used to flip the whole hold to
     * `refunded`, so the seller was paid nothing for the pieces the buyer
     * kept. Now partial refunds accumulate here, the hold stays live, and
     * the payout ledger pays the seller the unrefunded share. Only a refund
     * of everything still held flips status to `refunded`.
     */
    refundedMinor: bigint("refunded_minor", { mode: "number" }).notNull().default(0),

    /** Admin freeze — a disputed hold is skipped by release + payout until
     *  cleared. Set with a reason; cleared by nulling both. */
    frozenAt: timestamp("frozen_at", { withTimezone: true }),
    frozenReason: text("frozen_reason"),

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
