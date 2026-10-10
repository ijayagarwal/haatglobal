/**
 * order_items — one row per cart line at checkout (Build Spec §14.4).
 *
 * Each row carries:
 *   • FKs to product / variant / seller (set null on delete so order
 *     history survives a seller archiving / deleting an SKU).
 *   • Snapshots of the title, photo URL, and variant label at order time
 *     so we can render order history honestly even after the source
 *     product changes.
 *   • Per-line money in BUYER currency (minor) — `lineSubtotalMinor` is
 *     qty × unit, `lineDutyMinor` is the line's contribution to the
 *     bundle duty.
 *   • `unitPriceInrMinor` is kept too — that's what the seller will
 *     ultimately settle on at payout time, against the snapshot FX.
 */

import { relations } from "drizzle-orm";
import { bigint, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { orders } from "./orders";
import { productVariants } from "./product-variants";
import { products } from "./products";
import { sellers } from "./sellers";

export const orderItems = pgTable(
  "order_items",
  {
    id: primaryId(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),

    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    variantId: uuid("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    sellerId: uuid("seller_id").references(() => sellers.id, { onDelete: "set null" }),

    qty: integer("qty").notNull(),

    // Money snapshots — buyer currency in minor units.
    // unitPriceInrMinor is the buyer's LIST price per unit (INR paise) — what
    // the line was priced at, including haat's margin (and a reseller's
    // margin, if bought through a resale link).
    unitPriceInrMinor: bigint("unit_price_inr_minor", { mode: "number" }).notNull(),
    // What the SELLER is paid per unit (INR paise) — their own price at order
    // time, snapshotted so a later price edit can't change a settled sale.
    // NULL on orders placed before the seller-price model (settled under the
    // commission terms of the time; see lib/payouts/ledger.ts).
    sellerUnitPriceInrMinor: bigint("seller_unit_price_inr_minor", { mode: "number" }),
    // Bought through an ambassador's resale link: which link, and the
    // reseller's margin per unit (INR paise) included in unitPriceInrMinor.
    // Plain uuid (no FK) to keep the schema graph acyclic.
    resaleLinkId: uuid("resale_link_id"),
    resaleMarginInrMinor: bigint("resale_margin_inr_minor", { mode: "number" }),
    lineSubtotalMinor: bigint("line_subtotal_minor", { mode: "number" }).notNull(),
    lineDutyMinor: bigint("line_duty_minor", { mode: "number" }).notNull(),

    // Display snapshots so order history reads honestly later.
    titleSnapshot: text("title_snapshot").notNull(),
    photoUrlSnapshot: text("photo_url_snapshot"),
    variantLabelSnapshot: text("variant_label_snapshot"),

    ...timestamps,
  },
  (t) => [
    index("order_items_order_idx").on(t.orderId),
    index("order_items_seller_idx").on(t.sellerId),
    index("order_items_product_idx").on(t.productId),
  ],
);

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, { fields: [orderItems.productId], references: [products.id] }),
  seller: one(sellers, { fields: [orderItems.sellerId], references: [sellers.id] }),
}));

export type OrderItem = typeof orderItems.$inferSelect;
export type NewOrderItem = typeof orderItems.$inferInsert;
