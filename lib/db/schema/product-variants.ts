/**
 * product_variants — per-SKU variant of a product. (Spec §14.3)
 *
 * Variant axes (colour / size / material) live in the `attributes` jsonb so
 * the table doesn't need a column per axis. Stock tracking is per-variant.
 *
 * `priceDeltaInr` is the override on top of the product's base price (in
 * paise). NULL means the variant inherits the base price unchanged.
 *
 * Like the product, a variant carries two deltas (lib/pricing/markup.ts):
 * `sellerPriceDeltaInr` is what the seller set (and is paid), and
 * `priceDeltaInr` is the buyer-facing delta with haat's margin applied.
 */

import { relations } from "drizzle-orm";
import { bigint, boolean, index, integer, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { products } from "./products";

export const productVariants = pgTable(
  "product_variants",
  {
    id: primaryId(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),

    sku: text("sku"),
    label: text("label"), // human-readable, e.g. "Maroon · M"
    attributes: jsonb("attributes").$type<Record<string, string>>(),

    priceDeltaInr: bigint("price_delta_inr", { mode: "number" }),
    sellerPriceDeltaInr: bigint("seller_price_delta_inr", { mode: "number" }),
    stock: integer("stock").notNull().default(0),
    available: boolean("available").notNull().default(true),

    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("product_variants_product_idx").on(t.productId),
    index("product_variants_sku_idx").on(t.sku),
  ],
);

export const productVariantsRelations = relations(productVariants, ({ one }) => ({
  product: one(products, {
    fields: [productVariants.productId],
    references: [products.id],
  }),
}));

export type ProductVariant = typeof productVariants.$inferSelect;
export type NewProductVariant = typeof productVariants.$inferInsert;
