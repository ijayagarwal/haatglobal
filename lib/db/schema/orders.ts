/**
 * orders — one row per buyer checkout (Build Spec §14.4).
 *
 * Shape notes:
 *   • `orderNumber` is the human-facing identifier (HAT-YYYY-NNNNNN). The
 *     INT comes from a Postgres sequence (`haat_order_seq`) so two
 *     concurrent checkouts can't collide. Migration creates the sequence.
 *   • `userId` is nullable — guest checkout is supported (the cart store
 *     ships with no auth), so buyerEmail + orderNumber are the recovery
 *     handle until the buyer claims the order via sign-in.
 *   • `shipTo` is a jsonb snapshot of the address typed at checkout. We
 *     deliberately don't normalise to an addresses table at MVP — the
 *     buyer-account `/account/addresses` surface (P3.C087) will store
 *     reusable addresses; orders keep the moment-in-time copy for legal
 *     + carrier audit.
 *   • Money is in the BUYER'S CURRENCY (minor units). Sellers always
 *     settle in INR — payout breakdown happens at payout time (P4) by
 *     converting `escrow_holds.amountMinor` back through the recorded
 *     `fxRefreshedAt` snapshot.
 *   • `paymentIntentId` is whatever the PSP gave us (Stripe pi_…,
 *     Razorpay order_…, mock pi_mock_…). `paymentProvider` records which
 *     PSP — necessary for the eventual refund/dispute path.
 */

import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { orderStatusEnum, primaryId, timestamps } from "./_shared";
import { users } from "./users";

export type ShipToSnapshot = {
  fullName: string;
  line1: string;
  line2?: string;
  city: string;
  region: string;
  postalCode: string;
  /** ISO-2 code, or "OTHER" for an out-of-list destination. */
  country: string;
  /** Free-text country name when country === "OTHER". */
  countryName?: string;
};

export const orders = pgTable(
  "orders",
  {
    id: primaryId(),
    orderNumber: text("order_number").notNull().unique(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),

    buyerEmail: text("buyer_email").notNull(),
    buyerPhone: text("buyer_phone"),
    shipTo: jsonb("ship_to").$type<ShipToSnapshot>().notNull(),

    // Buyer-currency totals (minor units).
    subtotalMinor: bigint("subtotal_minor", { mode: "number" }).notNull(),
    // What a discount code took off the SUBTOTAL (never off shipping, duty
    // or tax — those are owed onward regardless). Stored so the order is
    // self-describing without joining the redemption row.
    discountMinor: bigint("discount_minor", { mode: "number" }).notNull().default(0),
    discountCode: text("discount_code"),
    shippingMinor: bigint("shipping_minor", { mode: "number" }).notNull(),
    dutyMinor: bigint("duty_minor", { mode: "number" }).notNull(),
    taxMinor: bigint("tax_minor", { mode: "number" }).notNull(),
    totalMinor: bigint("total_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(), // ISO 4217

    status: orderStatusEnum("status").notNull().default("pending"),

    paymentProvider: text("payment_provider").notNull(), // mock | razorpay | stripe
    paymentIntentId: text("payment_intent_id").notNull(),

    /** Snapshot of when the FX rate sheet was refreshed at order time. */
    fxRefreshedAt: text("fx_refreshed_at"),

    /** haat's margin (bps) in force when the order was placed — so a later
     *  margin change never rewrites how a past order is read. NULL before
     *  the seller-price model existed. */
    markupBps: integer("markup_bps"),

    /** Ambassador this order is attributed to (link click or resale link),
     *  for reporting. Plain uuid — no FK, to keep the schema graph acyclic;
     *  the earnings ledger (ambassador_earnings) carries the real FKs. */
    ambassadorId: uuid("ambassador_id"),
    /** "link" | "resale" — how the attribution was made. */
    attributionSource: text("attribution_source"),

    placedAt: timestamp("placed_at", { withTimezone: true }).defaultNow().notNull(),

    /** B2B $1 sample orders bypass the normal cart + landed-cost pipe.
     *  Build Spec §9.4. Tagged here so the sample-cap query, the
     *  conversion-nudge cron, and the seller's sample-to-order stats
     *  can scope their reads. Always single-line, single-seller. */
    isSample: boolean("is_sample").notNull().default(false),
    /** Milestones at which the conversion-nudge cron has already
     *  fired ("7d", "14d"). The cron compares against the post-
     *  delivery elapsed days + this array to decide whether to
     *  send. Persisted (not just relying on email idempotency) so
     *  the dev/mock email path doesn't re-send hourly. */
    sampleNudgesSent: jsonb("sample_nudges_sent").$type<string[]>().notNull().default([]),

    ...timestamps,
  },
  (t) => [
    index("orders_user_idx").on(t.userId),
    index("orders_placed_idx").on(t.placedAt),
    index("orders_status_idx").on(t.status),
    index("orders_payment_intent_idx").on(t.paymentIntentId),
    // Sample-cap query: WHERE user_id=$ AND is_sample=true AND placed_at > now()-30d
    index("orders_user_sample_idx").on(t.userId, t.isSample, t.placedAt),
  ],
);

export const ordersRelations = relations(orders, ({ one }) => ({
  user: one(users, { fields: [orders.userId], references: [users.id] }),
}));

export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
