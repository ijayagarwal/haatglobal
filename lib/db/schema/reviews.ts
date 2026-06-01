/**
 * reviews — buyer-authored reviews on delivered orders. Build Spec §14.6, Plan P5.C001.
 *
 * One row per (orderItem, buyer) pair — buyers review per-line, not per-order, so a
 * three-seller order yields three potential reviews. `orderItemId` is the
 * verified-purchase anchor: the row only exists because that line was on a delivered
 * shipment to that buyer (the submit action enforces this server-side).
 *
 * `productId` + `sellerId` are denormalised for fast aggregate queries on the
 * product page + seller story page (no join needed for the "n reviews, x.x avg"
 * pills). Both FK to the source rows so cascading deletes stay honest.
 *
 * Media: `photoUrls` + `videoUrls` are public Supabase Storage URLs (the buyer's
 * own evidence; the bucket is public-read because the review itself is public).
 * Spec §5: up to 5 media total, 30s video max — enforced in the submission
 * server action, not at the DB layer (so an admin can post-edit if needed).
 *
 * Status lifecycle:
 *   pending  — submitted, awaiting AI moderation (P5.C003)
 *   published — visible on product/seller pages
 *   flagged  — AI flagged for human review, sits in admin queue
 *   rejected — admin or AI rejected; never surfaces
 *
 * `helpfulCount` denormalises the count of helpful votes (P5.C004); the per-vote
 * row lives in `review_helpful` so a buyer can't double-vote.
 *
 * `sellerResponse` carries the seller's optional one-shot public reply (P5.C009).
 * NULL until set; once set, can be edited but not deleted.
 */

import { relations } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { orderItems } from "./order-items";
import { orders } from "./orders";
import { products } from "./products";
import { sellers } from "./sellers";
import { users } from "./users";

export const reviewStatusEnum = pgEnum("review_status", [
  "pending",
  "published",
  "flagged",
  "rejected",
]);

export const reviews = pgTable(
  "reviews",
  {
    id: primaryId(),

    /** Verified-purchase anchor — every review references exactly one
     *  order_items row. The submit action enforces ownership + that the
     *  parent shipment hit `delivered`. */
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    /** Parent order for cross-reference queries. */
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),

    /** Denormalised for fast aggregates on product + seller pages. */
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sellerId: uuid("seller_id")
      .notNull()
      .references(() => sellers.id, { onDelete: "cascade" }),

    /** Reviewing buyer. Required — guest reviews aren't allowed even on guest
     *  orders (we need an identity for moderation + abuse trail). The buyer
     *  signs in (magic link if necessary) to leave the review. */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    rating: integer("rating").notNull(), // 1-5
    title: text("title"),
    body: text("body"),

    /** Public Supabase Storage URLs. Caller validates count + extension. */
    photoUrls: jsonb("photo_urls").$type<string[]>().notNull().default([]),
    videoUrls: jsonb("video_urls").$type<string[]>().notNull().default([]),

    status: reviewStatusEnum("status").notNull().default("pending"),

    /** AI-moderation rationale + confidence; visible in admin queue. */
    moderationLabel: text("moderation_label"), // "clean" | "spam" | "profanity" | "off_topic" | "needs_human"
    moderationConfidence: doublePrecision("moderation_confidence"), // 0-1
    moderationNotes: text("moderation_notes"),

    /** Denormalised helpful-count for fast sort + display. Source of truth is
     *  the review_helpful join table. */
    helpfulCount: integer("helpful_count").notNull().default(0),

    /** Seller's one-shot public reply (P5.C009). Optional. */
    sellerResponse: text("seller_response"),
    sellerResponseAt: timestamp("seller_response_at", { withTimezone: true }),

    /** Whether the buyer marked their identity as anonymous (display only —
     *  the userId stays for moderation). */
    anonymous: boolean("anonymous").notNull().default(false),

    publishedAt: timestamp("published_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    index("reviews_product_idx").on(t.productId, t.status),
    index("reviews_seller_idx").on(t.sellerId, t.status),
    index("reviews_user_idx").on(t.userId),
    index("reviews_order_idx").on(t.orderId),
    index("reviews_status_idx").on(t.status),
    // One review per buyer per order-item line. Re-submission is an edit, not
    // a new row. Enforced at the DB so a race doesn't write two.
    uniqueIndex("reviews_orderitem_user_unq").on(t.orderItemId, t.userId),
  ],
);

export const reviewsRelations = relations(reviews, ({ one }) => ({
  orderItem: one(orderItems, {
    fields: [reviews.orderItemId],
    references: [orderItems.id],
  }),
  order: one(orders, { fields: [reviews.orderId], references: [orders.id] }),
  product: one(products, { fields: [reviews.productId], references: [products.id] }),
  seller: one(sellers, { fields: [reviews.sellerId], references: [sellers.id] }),
  user: one(users, { fields: [reviews.userId], references: [users.id] }),
}));

export type Review = typeof reviews.$inferSelect;
export type NewReview = typeof reviews.$inferInsert;

// ---------------------------------------------------------------------------
// review_helpful — one row per (review, voter) pair. P5.C004.
// ---------------------------------------------------------------------------

export const reviewHelpful = pgTable(
  "review_helpful",
  {
    id: primaryId(),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [
    // One vote per buyer per review.
    uniqueIndex("review_helpful_review_user_unq").on(t.reviewId, t.userId),
    index("review_helpful_review_idx").on(t.reviewId),
  ],
);

export const reviewHelpfulRelations = relations(reviewHelpful, ({ one }) => ({
  review: one(reviews, { fields: [reviewHelpful.reviewId], references: [reviews.id] }),
  user: one(users, { fields: [reviewHelpful.userId], references: [users.id] }),
}));

export type ReviewHelpful = typeof reviewHelpful.$inferSelect;
export type NewReviewHelpful = typeof reviewHelpful.$inferInsert;
