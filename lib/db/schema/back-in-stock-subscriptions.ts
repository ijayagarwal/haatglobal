/**
 * back_in_stock_subscriptions — Plan P5.C068.
 *
 * One row per (user, variant) subscription. When the variant
 * flips from stock=0 to stock>0, the price-drop / back-in-stock
 * cron picks up these rows + emails the buyer. notifiedAt locks
 * the row so the next stock event doesn't re-fire.
 *
 * Build Spec §6.1 — "back-in-stock alerts (variant level)".
 *
 * Unique on (userId, variantId) so re-subscribing is idempotent.
 */

import { relations } from "drizzle-orm";
import { index, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { productVariants } from "./product-variants";
import { users } from "./users";

export const backInStockSubscriptions = pgTable(
  "back_in_stock_subscriptions",
  {
    id: primaryId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),

    /** Stamped when the alert fires; NULL means still waiting. The
     *  fan-out helper writes this so the next stock event doesn't
     *  re-notify. */
    notifiedAt: timestamp("notified_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    uniqueIndex("back_in_stock_user_variant_unq").on(t.userId, t.variantId),
    // Cron's "rows still waiting for a notification" query.
    index("back_in_stock_pending_idx").on(t.notifiedAt),
  ],
);

export const backInStockSubscriptionsRelations = relations(backInStockSubscriptions, ({ one }) => ({
  user: one(users, { fields: [backInStockSubscriptions.userId], references: [users.id] }),
  variant: one(productVariants, {
    fields: [backInStockSubscriptions.variantId],
    references: [productVariants.id],
  }),
}));

export type BackInStockSubscription = typeof backInStockSubscriptions.$inferSelect;
export type NewBackInStockSubscription = typeof backInStockSubscriptions.$inferInsert;
