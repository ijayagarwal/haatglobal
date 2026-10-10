/**
 * carts + cart_items — server-side cart persistence for signed-in buyers.
 *
 * Anonymous carts live in localStorage (Zustand). On login the local cart
 * merges into the user's server cart (Phase 3, P3.C041) so it follows them
 * across devices. The table exists now so that merge has a home.
 */

import { integer, pgTable, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { users } from "./users";

export const carts = pgTable("carts", {
  id: primaryId(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  ...timestamps,
});

export const cartItems = pgTable(
  "cart_items",
  {
    id: primaryId(),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull(),
    variantId: uuid("variant_id"),
    quantity: integer("quantity").notNull().default(1),
    /** Added from an ambassador's resale page — priced at that link's price
     *  (re-validated on every read). Plain uuid, no FK. */
    resaleLinkId: uuid("resale_link_id"),
    ...timestamps,
  },
  (t) => [uniqueIndex("cart_items_line_idx").on(t.cartId, t.productId, t.variantId)],
);

export type Cart = typeof carts.$inferSelect;
export type CartItemRow = typeof cartItems.$inferSelect;
