/**
 * products — the catalogue. (Spec §14.3)
 *
 * One row per listing. Variants (`product_variants`) and media (`product_media`)
 * sit in sibling tables; this row carries everything category/search/pricing.
 *
 * Pricing: `basePriceInr` is stored in paise (integer) — never floats for
 * money. Buyer-facing prices in foreign currency come from the landed-cost
 * calculator (P3.C031), not from this column directly.
 *
 * Translations: English is the source of truth in dedicated columns; other
 * locales live in `titleTranslations`/`descriptionTranslations` jsonb keyed by
 * ISO code. This avoids per-locale columns and lets Phase 1.5+ add Hindi,
 * Arabic, etc. without schema migration.
 *
 * Embeddings: `searchEmbedding` and `imageEmbedding` are pgvector columns —
 * filled by the embeddings job (P2.C076-080). Until that lands, columns are
 * NULL and search falls back to slug/title matching.
 */

import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
  vector,
} from "drizzle-orm/pg-core";
import { primaryId, productStatusEnum, timestamps } from "./_shared";
import { categories } from "./categories";
import { sellers } from "./sellers";

export const products = pgTable(
  "products",
  {
    id: primaryId(),
    sellerId: uuid("seller_id")
      .notNull()
      .references(() => sellers.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    // The shelf inside the category (lib/categories/subcategories.ts —
    // e.g. apparel → mens-fashion). Static-config slugs, not a table, so
    // the taxonomy ships with code. Required at publish when the category
    // defines shelves; drives buyer filter chips + the Google feed's
    // google_product_category / gender / size attributes.
    subcategorySlug: text("subcategory_slug"),

    status: productStatusEnum("status").notNull().default("draft"),
    slug: text("slug").unique(),

    // Pending taxonomy proposal this listing is waiting on (P-round T2).
    // A seller who can't find the right shelf proposes one; the product
    // publishes immediately carrying this id, and admin approval backfills
    // subcategorySlug across every product that referenced the proposal.
    // No FK: the proposals table is defined after products, and a dangling
    // id here is harmless (the backfill is keyed the other way round).
    categoryProposalId: uuid("category_proposal_id"),

    // Seller-named category for crafts outside the curated taxonomy
    // (India's catalogue is wide — hand tools, brassware, etc.). When set,
    // categoryId is null and this free-text label is what buyers see. Kept
    // off the curated `categories` table on purpose so the taxonomy that
    // powers /c stays clean + admin-controlled.
    customCategory: text("custom_category"),

    // Copy
    titleEn: text("title_en").notNull(),
    titleTranslations: jsonb("title_translations").$type<Record<string, string>>(),
    descriptionEn: text("description_en"),
    descriptionTranslations: jsonb("description_translations").$type<Record<string, string>>(),

    // Private seller note — visible ONLY to the seller (never to buyers).
    // A scratchpad for per-SKU fulfilment details the seller needs to
    // recall when an order comes in (shelf location, variant specifics,
    // packing notes). Surfaced on the seller's order-detail view.
    sellerNote: text("seller_note"),

    // Customs + logistics (lib/listing/measurements.ts)
    hsCode: text("hs_code"),
    // SHIPPING weight in whole grams, rounded up from what the seller typed —
    // what the rate card and carriers use.
    weightG: integer("weight_g"),
    // The weight exactly as the seller entered it, for display: decimals and
    // their unit (a 1.25 ct sapphire, a 4.75 g ring, a 2.4 kg rug).
    weightValue: numeric("weight_value", { precision: 14, scale: 4, mode: "number" }),
    weightUnit: text("weight_unit"), // g | kg | mg | ct | oz | lb
    // Dimensions in centimetres with two decimals (were whole cm — a 6 mm
    // stud couldn't be described, and a decimal failed to save).
    lengthCm: numeric("length_cm", { precision: 10, scale: 2, mode: "number" }),
    widthCm: numeric("width_cm", { precision: 10, scale: 2, mode: "number" }),
    heightCm: numeric("height_cm", { precision: 10, scale: 2, mode: "number" }),
    dimensionUnit: text("dimension_unit"), // cm | mm | in — how to show them back
    shipToCountryCodes: text("ship_to_country_codes").array(),

    // Pricing — paise (INR × 100), integers. TWO prices (lib/pricing/markup.ts):
    //
    //   sellerPriceInr — what the seller asked for, and is paid in full.
    //                    Seller-side surfaces read and write this one.
    //   basePriceInr   — the buyer's LIST price: seller price + haat's margin
    //                    (pricing.markupBps, 25%), rounded up to the rupee.
    //                    Every buyer surface reads this one, so browse,
    //                    product page, cart, checkout, feeds and search can't
    //                    disagree. Written only via listPriceFromSellerPrice
    //                    (or the catalogue repricer when the margin changes).
    //
    // sellerPriceInr is NULL only on rows from before the margin existed and
    // not yet backfilled; readers fall back to deriving it from basePriceInr.
    // Buyer-currency prices are converted from basePriceInr at request time.
    basePriceInr: bigint("base_price_inr", { mode: "number" }),
    sellerPriceInr: bigint("seller_price_inr", { mode: "number" }),

    // Inventory — product-level stock for no-variant listings. Products
    // WITH variants track stock per-variant (product_variants.stock);
    // this column is ignored for them. NULL means "not set yet" (legacy
    // drafts); publish requires either madeToOrder, a stockQty >= 1, or
    // at least one variant.
    stockQty: integer("stock_qty"),
    // Made-to-order pieces have no finite stock — each order is crafted
    // on demand. Mutually exclusive with stockQty in the editor.
    madeToOrder: boolean("made_to_order").notNull().default(false),

    // Bulk RFQ — seller opt-in. When rfqEnabled, the listing shows buyers a
    // "Request a bulk quote" action for orders at/above rfqMinQty. Entirely
    // the seller's choice; off by default.
    rfqEnabled: boolean("rfq_enabled").notNull().default(false),
    rfqMinQty: integer("rfq_min_qty"),
    // Wholesale-only: the piece sells ONLY in bulk (via RFQ), never as a
    // single add-to-cart order. Implies rfqEnabled. Some sellers don't want
    // retail orders at all. Buyers can filter for bulk-orderable listings.
    bulkOnly: boolean("bulk_only").notNull().default(false),

    // Trust + certification
    giTagCertified: boolean("gi_tag_certified").notNull().default(false),
    giTagRegion: text("gi_tag_region"),
    certifications: jsonb("certifications").$type<Array<{ kind: string; ref?: string }>>(),
    exportReadinessScore: integer("export_readiness_score"),

    // Moderation
    restrictedGoodsFlag: boolean("restricted_goods_flag").notNull().default(false),
    flaggedReasons: jsonb("flagged_reasons").$type<string[]>(),

    // Engagement
    viewCount: integer("view_count").notNull().default(0),
    orderCount: integer("order_count").notNull().default(0),

    publishedAt: timestamp("published_at", { withTimezone: true }),

    // Search / similarity (filled by P2.C076-080 jobs)
    searchEmbedding: vector("search_embedding", { dimensions: 1536 }),
    imageEmbedding: vector("image_embedding", { dimensions: 512 }),

    // AI Listing Creator output that doesn't have a first-class column yet.
    // searchTags will graduate to its own column when search lands (P3.C021);
    // the price band + categoryConfidence live here long-term as analytics.
    aiMetadata: jsonb("ai_metadata").$type<{
      searchTags?: string[];
      categoryConfidence?: number;
      priceMinUsd?: number;
      priceMaxUsd?: number;
      generatedAt?: string;
      model?: string;
      elapsedMs?: number;
    }>(),

    ...timestamps,
  },
  (t) => [
    index("products_seller_idx").on(t.sellerId),
    index("products_category_idx").on(t.categoryId),
    index("products_status_idx").on(t.status),
    index("products_published_at_idx").on(t.publishedAt),
    index("products_gi_idx").on(t.giTagCertified),
    // P6.C023 — covers the homepage "Just landed" sort + the
    // collection-index "by recency among published" reads.
    index("products_status_published_at_idx").on(t.status, t.publishedAt.desc()),
    // Units are a closed set (lib/listing/measurements.ts); NULL = legacy row.
    check(
      "products_weight_unit_check",
      sql`${t.weightUnit} IS NULL OR ${t.weightUnit} IN ('g', 'kg', 'mg', 'ct', 'oz', 'lb')`,
    ),
    check(
      "products_dimension_unit_check",
      sql`${t.dimensionUnit} IS NULL OR ${t.dimensionUnit} IN ('cm', 'mm', 'in')`,
    ),
  ],
);

export const productsRelations = relations(products, ({ one }) => ({
  seller: one(sellers, {
    fields: [products.sellerId],
    references: [sellers.id],
  }),
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
}));

export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
