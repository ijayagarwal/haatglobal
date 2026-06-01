/**
 * refund_requests — Build Spec §14.6, Plan P4.C056.
 *
 * One row per buyer-initiated request to refund or return part of an
 * order. The Smart Returns auto-router (P4.C058) decides the
 * resolution path per the bundle's buyer-currency value:
 *
 *   • Tier 1 (<$50 equiv) → Keep-It-Refund: auto-approved, refund
 *     issued within 3 business days, no return shipment.
 *   • Tier 2 ($50-$500)   → partial refund offer OR return-to-hub.
 *   • Tier 3 ($500+)      → full return with seller-paid shipping for
 *     genuine defects.
 *
 * `tier` captures which path the router took. `status` walks the
 * lifecycle (pending → approved → refunded → closed, with contested
 * + denied escapes the dispute flow consumes in P4.C061-065).
 *
 * `photoUrls` are public Supabase Storage URLs the buyer uploaded
 * with the request (≤4 photos, JPEG/PNG/WebP, ≤8MB each). The bucket
 * + upload helper is provisioned alongside the buyer surface.
 *
 * `escrowHoldId` ties the request to the per-seller escrow hold so
 * the refund action's transactional flip is one query: refund_request
 * → resolution → hold.status='refunded'.
 */

import { relations } from "drizzle-orm";
import { bigint, index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { escrowHolds } from "./escrow-holds";
import { orderItems } from "./order-items";
import { orders } from "./orders";
import { sellers } from "./sellers";
import { users } from "./users";

/** Auto-routing tier the request lands in at submit time. */
export const refundTierEnum = pgEnum("refund_tier", [
  "keep_it",
  "partial_or_return",
  "full_return",
]);

/** Lifecycle. */
export const refundStatusEnum = pgEnum("refund_status", [
  "pending", // submitted, awaiting auto-routing or seller response
  "approved", // resolution decided + ready to dispatch the refund
  "refunded", // payment provider returned ok + escrow hold flipped
  "contested", // seller pushed back; admin queue picks it up (P4.C061)
  "denied", // admin (or auto-route) said no
  "closed", // terminal; everything settled
]);

/** Why the buyer raised the request. Drives both the auto-router
 *  decision + the message templates the buyer + seller see. */
export const refundReasonEnum = pgEnum("refund_reason", [
  "damaged_in_transit",
  "wrong_item",
  "not_as_described",
  "never_arrived",
  "other",
]);

/** What the resolution looks like. */
export const refundResolutionEnum = pgEnum("refund_resolution", [
  "keep_it_refund", // full refund, no return
  "partial_refund", // partial refund, no return
  "full_refund_return", // full refund + buyer returns the item
]);

export const refundRequests = pgTable(
  "refund_requests",
  {
    id: primaryId(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    /** Single-item scope; multi-item refunds are out of MVP scope. */
    orderItemId: uuid("order_item_id").references(() => orderItems.id, {
      onDelete: "set null",
    }),
    /** Seller whose bundle the line belongs to. */
    sellerId: uuid("seller_id").references(() => sellers.id, { onDelete: "set null" }),
    /** Buyer-side requestor. NULL for guest checkout (orderItemId still
     *  pins the affected line). */
    requestedByUserId: uuid("requested_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** Escrow hold the resolution flips. NULL on requests that arrive
     *  post-release (handled via the dispute flow in P4.C061-065). */
    escrowHoldId: uuid("escrow_hold_id").references(() => escrowHolds.id, {
      onDelete: "set null",
    }),

    reason: refundReasonEnum("reason").notNull(),
    /** Buyer's free-text detail, capped at the form layer. */
    note: text("note"),

    /** Tier the router landed on at submission. */
    tier: refundTierEnum("tier").notNull(),
    /** Resolution the router chose / admin set. */
    resolution: refundResolutionEnum("resolution"),

    /** Buyer-currency amount of the original line (informational —
     *  the refund itself is calculated against payment provider). */
    lineAmountMinor: bigint("line_amount_minor", { mode: "number" }).notNull(),
    /** Buyer-currency amount actually refunded; populated on resolution. */
    refundedAmountMinor: bigint("refunded_amount_minor", { mode: "number" }),
    currency: text("currency").notNull(),

    /** Public Supabase Storage URLs of buyer photos (≤4). */
    photoUrls: jsonb("photo_urls").$type<string[]>().notNull().default([]),

    status: refundStatusEnum("status").notNull().default("pending"),

    /** When the refund actually settled (provider success). */
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    /** When the seller contested (if they did). */
    contestedAt: timestamp("contested_at", { withTimezone: true }),
    /** Reason the seller gave when contesting; surfaced in admin queue. */
    contestNote: text("contest_note"),

    ...timestamps,
  },
  (t) => [
    index("refund_requests_order_idx").on(t.orderId),
    index("refund_requests_seller_idx").on(t.sellerId),
    index("refund_requests_status_idx").on(t.status),
    index("refund_requests_user_idx").on(t.requestedByUserId),
    // Composite for the seller-side refund card + the admin queue's
    // contested/pending filter (P4.C062 / P4.C094) — both predicates
    // touch (seller_id, status) or (status, *).
    index("refund_requests_seller_status_idx").on(t.sellerId, t.status),
  ],
);

export const refundRequestsRelations = relations(refundRequests, ({ one }) => ({
  order: one(orders, { fields: [refundRequests.orderId], references: [orders.id] }),
  orderItem: one(orderItems, {
    fields: [refundRequests.orderItemId],
    references: [orderItems.id],
  }),
  seller: one(sellers, { fields: [refundRequests.sellerId], references: [sellers.id] }),
  requestedBy: one(users, {
    fields: [refundRequests.requestedByUserId],
    references: [users.id],
  }),
  escrowHold: one(escrowHolds, {
    fields: [refundRequests.escrowHoldId],
    references: [escrowHolds.id],
  }),
}));

export type RefundRequest = typeof refundRequests.$inferSelect;
export type NewRefundRequest = typeof refundRequests.$inferInsert;
