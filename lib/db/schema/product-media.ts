/**
 * product_media — images + video attached to a product. (Spec §14.3)
 *
 * Stored in Supabase Storage under `products/{seller_id}/{product_id}/`.
 * The DB row carries the URL/path + display metadata. The first media row
 * with `isPrimary=true` is the hero shot used in cards, OG images, emails.
 *
 * `quality_score` stays NULL at MVP — image AI is deferred to Phase 1.5
 * per user direction; we upload-as-is.
 */

import { relations } from "drizzle-orm";
import { boolean, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { mediaTypeEnum, primaryId, timestamps } from "./_shared";
import { products } from "./products";

export const productMedia = pgTable(
  "product_media",
  {
    id: primaryId(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),

    type: mediaTypeEnum("type").notNull().default("image"),
    storagePath: text("storage_path").notNull(),
    url: text("url"),
    alt: text("alt"),

    widthPx: integer("width_px"),
    heightPx: integer("height_px"),
    bytes: integer("bytes"),

    qualityScore: integer("quality_score"), // 0–100, NULL until P1.5 AI pipeline
    isPrimary: boolean("is_primary").notNull().default(false),

    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("product_media_product_idx").on(t.productId),
    index("product_media_primary_idx").on(t.productId, t.isPrimary),
  ],
);

export const productMediaRelations = relations(productMedia, ({ one }) => ({
  product: one(products, {
    fields: [productMedia.productId],
    references: [products.id],
  }),
}));

export type ProductMedia = typeof productMedia.$inferSelect;
export type NewProductMedia = typeof productMedia.$inferInsert;
