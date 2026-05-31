/**
 * collection_products — join between collections and the products in them.
 *
 * Position drives display order within the collection's grid (curators
 * pick the lead piece; the rest follow). Composite-key unique index
 * prevents duplicate listings within one collection.
 *
 * `(productId, collectionId)` index serves the inverse lookup ("which
 * collections is this product in?") for the product-page badge when it
 * lands (Phase 5).
 */

import { index, integer, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./_shared";
import { collections } from "./collections";
import { products } from "./products";

export const collectionProducts = pgTable(
  "collection_products",
  {
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.collectionId, t.productId] }),
    index("collection_products_position_idx").on(t.collectionId, t.position),
    index("collection_products_product_idx").on(t.productId),
  ],
);

export type CollectionProduct = typeof collectionProducts.$inferSelect;
export type NewCollectionProduct = typeof collectionProducts.$inferInsert;
