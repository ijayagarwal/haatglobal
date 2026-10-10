/**
 * notifications — Plan P5.C086-089.
 *
 * In-app feed for sellers + buyers + B2B. One row per event the
 * user should know about. The bell badge (P5.C087) counts unread;
 * the dropdown shows the last 10; the digest cron (P5.C089)
 * emails anything still unread after 24h.
 *
 * Kind is a closed enum — every new caller site has to land here
 * first, which keeps the dropdown render + digest filter +
 * analytics taxonomy in sync.
 */

import { relations } from "drizzle-orm";
import { index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { users } from "./users";

export const notificationKindEnum = pgEnum("notification_kind", [
  // Seller-facing
  "new_order",
  "new_review",
  "rfq_invite",
  "quote_accepted",
  "shipment_delivered",
  "stock_low",
  "quote_request", // buyer asked for a bulk quote on a listing
  // Buyer / B2B
  "quote_first_arrival",
  "milestone_posted",
  "quote_response", // seller replied to the buyer's bulk quote request
  // Cross-cutting
  "support_reply",
  // A seller's proposed category/shelf was approved or rejected.
  "taxonomy_reviewed",
  // Someone this buyer invited placed their first order.
  "referral_rewarded",
  // A payout left haat for the seller's bank (manual transfer or RazorpayX).
  "payout_sent",
  // Ambassador programme: application decided, an earning landed, a payout sent.
  "ambassador_status",
  "ambassador_earning",
  "ambassador_payout",
  // haat Ads: a campaign plan was sent, went live, or finished (results in).
  "ad_campaign_update",
]);

export const notifications = pgTable(
  "notifications",
  {
    id: primaryId(),
    /** Recipient. */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: notificationKindEnum("kind").notNull(),

    /** Human-readable title rendered in the dropdown. */
    title: text("title").notNull(),
    /** Optional second line — kept short, no markdown. */
    body: text("body"),
    /** Where the click lands. Internal paths only. */
    href: text("href").notNull(),

    /** Structured context for the digest email + analytics. */
    payload: jsonb("payload").$type<Record<string, string | number | boolean>>(),

    /** Set when the user marks it read OR clicks the dropdown link. */
    readAt: timestamp("read_at", { withTimezone: true }),
    /** Set when the 24h digest cron has already included this row. */
    emailedAt: timestamp("emailed_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    // Dropdown query: last 10 by createdAt for a user.
    index("notifications_user_created_idx").on(t.userId, t.createdAt),
    // Unread count badge: WHERE userId=$ AND readAt IS NULL.
    index("notifications_user_unread_idx").on(t.userId, t.readAt),
    // Digest cron: WHERE readAt IS NULL AND emailedAt IS NULL AND createdAt < now()-24h.
    index("notifications_digest_idx").on(t.readAt, t.emailedAt, t.createdAt),
  ],
);

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, { fields: [notifications.userId], references: [users.id] }),
}));

export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;
export type NotificationKind = Notification["kind"];
