/**
 * wishlists + wishlist_items — buyer's saved-for-later list (Spec §6.1).
 *
 * One wishlist per user (unique on userId). Anonymous buyers can't have a
 * wishlist — the heart button toasts a "Sign in to save" prompt instead.
 * Anonymous-to-authed merge isn't applicable here (no localStorage cache)
 * because the wishlist is intentionally an authed-only feature, unlike the
 * cart.
 *
 * `wishlist_items` has a unique index on (wishlistId, productId) so toggle
 * semantics are safe under contention — clicking "save" twice never
 * duplicates a line.
 */

import { index, pgTable, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { products } from "./products";
import { users } from "./users";

export const wishlists = pgTable("wishlists", {
  id: primaryId(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  ...timestamps,
});

export const wishlistItems = pgTable(
  "wishlist_items",
  {
    id: primaryId(),
    wishlistId: uuid("wishlist_id")
      .notNull()
      .references(() => wishlists.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("wishlist_items_line_idx").on(t.wishlistId, t.productId),
    index("wishlist_items_product_idx").on(t.productId),
  ],
);

export type Wishlist = typeof wishlists.$inferSelect;
export type WishlistItem = typeof wishlistItems.$inferSelect;
