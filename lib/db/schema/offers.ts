/**
 * discount_codes + discount_redemptions + referrals — engagement mechanics.
 *
 * Everything a buyer can be offered runs through `discount_codes`, including
 * referral rewards: a referral doesn't mint store credit (a whole money
 * primitive with its own ledger, expiry and refund semantics) — it issues a
 * personal discount code. One mechanism, one place to audit, one set of
 * limits, and admins already know how to reason about it.
 *
 * Money is stored the way the rest of the system stores it: integer minor
 * units, never floats. A percent discount carries `value` as whole percent;
 * a fixed discount carries `value` as minor units in `currency`.
 *
 * Redemption limits are enforced against `discount_redemptions`, which is
 * written inside the order transaction — so two simultaneous checkouts can't
 * both spend the last use of a one-shot code.
 */

import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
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
import { orders } from "./orders";
import { users } from "./users";

export const discountKindEnum = pgEnum("discount_kind", ["percent", "fixed"]);

export const referralStatusEnum = pgEnum("referral_status", [
  /** Referee signed up through the link; no qualifying order yet. */
  "pending",
  /** Referee's first order was paid — the referrer's reward is issued. */
  "rewarded",
  /** Closed without reward (self-referral, fraud, expiry). */
  "void",
]);

export const discountCodes = pgTable(
  "discount_codes",
  {
    id: primaryId(),
    /** Always stored uppercase; matching is case-insensitive at the edge. */
    code: text("code").notNull(),
    /** Admin-facing label — why this code exists. */
    description: text("description"),

    kind: discountKindEnum("kind").notNull(),
    /** percent → 1..100. fixed → minor units of `currency`. */
    value: integer("value").notNull(),
    /** Only meaningful for `fixed`; percent codes apply in any currency. */
    currency: text("currency"),

    /** Order must reach this subtotal (minor, buyer currency) to qualify. */
    minSubtotalMinor: bigint("min_subtotal_minor", { mode: "number" }),
    /** Ceiling on a percent discount, so "20% off" can't cost us unboundedly. */
    maxDiscountMinor: bigint("max_discount_minor", { mode: "number" }),

    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),

    /** Total uses across all buyers; null = unlimited. */
    maxRedemptions: integer("max_redemptions"),
    /** Uses per buyer; defaults to one, which is what most offers mean. */
    perUserLimit: integer("per_user_limit").notNull().default(1),

    /** Restricts to buyers who have never had a paid order — the welcome offer. */
    newBuyersOnly: boolean("new_buyers_only").notNull().default(false),

    /** Personal codes (referral rewards) belong to exactly one buyer. */
    assignedUserId: uuid("assigned_user_id").references(() => users.id, {
      onDelete: "cascade",
    }),

    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("discount_codes_code_idx").on(t.code),
    index("discount_codes_active_idx").on(t.active),
    index("discount_codes_assigned_idx").on(t.assignedUserId),
  ],
);

export const discountRedemptions = pgTable(
  "discount_redemptions",
  {
    id: primaryId(),
    discountCodeId: uuid("discount_code_id")
      .notNull()
      .references(() => discountCodes.id, { onDelete: "cascade" }),
    /** Null for a guest checkout — the per-user limit only binds accounts. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    /** What the buyer actually saved, in the order's currency. */
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    ...timestamps,
  },
  (t) => [
    index("discount_redemptions_code_idx").on(t.discountCodeId),
    index("discount_redemptions_user_idx").on(t.userId),
    // One redemption per order, so a retried checkout can't double-count.
    uniqueIndex("discount_redemptions_order_idx").on(t.orderId),
  ],
);

export const referrals = pgTable(
  "referrals",
  {
    id: primaryId(),
    referrerUserId: uuid("referrer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The invited buyer. Unique: a person can only be referred once. */
    refereeUserId: uuid("referee_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    status: referralStatusEnum("status").notNull().default("pending"),
    /** The referee order that triggered the reward. */
    qualifyingOrderId: uuid("qualifying_order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    /** The personal code issued to the referrer as their reward. */
    rewardDiscountCodeId: uuid("reward_discount_code_id").references(() => discountCodes.id, {
      onDelete: "set null",
    }),
    rewardedAt: timestamp("rewarded_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("referrals_referee_idx").on(t.refereeUserId),
    index("referrals_referrer_idx").on(t.referrerUserId),
    index("referrals_status_idx").on(t.status),
  ],
);

export const discountCodesRelations = relations(discountCodes, ({ many, one }) => ({
  redemptions: many(discountRedemptions),
  assignedUser: one(users, {
    fields: [discountCodes.assignedUserId],
    references: [users.id],
  }),
}));

export const discountRedemptionsRelations = relations(discountRedemptions, ({ one }) => ({
  code: one(discountCodes, {
    fields: [discountRedemptions.discountCodeId],
    references: [discountCodes.id],
  }),
}));

export type DiscountCode = typeof discountCodes.$inferSelect;
export type NewDiscountCode = typeof discountCodes.$inferInsert;
export type DiscountRedemption = typeof discountRedemptions.$inferSelect;
export type Referral = typeof referrals.$inferSelect;
export type NewReferral = typeof referrals.$inferInsert;
