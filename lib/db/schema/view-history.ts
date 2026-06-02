/**
 * view_history — returning-buyer recently-viewed log. Build Spec
 * §6.1, Plan P5.C061.
 *
 * One row per (userId, productId). Visiting a product page calls
 * the recordProductView upsert which bumps `lastViewedAt` so the
 * order doesn't accumulate duplicates.
 *
 * Read patterns:
 *   • Buyer home "Continue browsing" — last 20 by lastViewedAt
 *   • Category page "Recently viewed" — last 6 in a given category
 *   • /account/buy-again placeholder — defer per spec §6.1 until
 *     60d of order data accumulates
 *
 * Retention: a daily purge (cron job at P5.C065 / P6 polish) drops
 * rows older than 90 days so the table stays bounded. The buyer
 * can also clear from settings (P5.C064 clearViewHistory action).
 */

import { relations } from "drizzle-orm";
import { index, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { primaryId } from "./_shared";
import { products } from "./products";
import { users } from "./users";

export const viewHistory = pgTable(
  "view_history",
  {
    id: primaryId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),

    /** Last time the buyer opened this product page. Drives the
     *  "Continue browsing" ordering. */
    lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    // (userId, productId) is the upsert key — one row per pair.
    uniqueIndex("view_history_user_product_unq").on(t.userId, t.productId),
    // Cheap "buyer home last-20" query.
    index("view_history_user_last_idx").on(t.userId, t.lastViewedAt),
  ],
);

export const viewHistoryRelations = relations(viewHistory, ({ one }) => ({
  user: one(users, { fields: [viewHistory.userId], references: [users.id] }),
  product: one(products, { fields: [viewHistory.productId], references: [products.id] }),
}));

export type ViewHistoryRow = typeof viewHistory.$inferSelect;
export type NewViewHistoryRow = typeof viewHistory.$inferInsert;
