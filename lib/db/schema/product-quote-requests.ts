/**
 * product_quote_requests — per-product bulk RFQ (seller opt-in).
 *
 * The simple replacement for the old matching-engine B2B: a signed-in buyer
 * asks one seller for a bulk price on one product. No contact details are
 * collected — the seller replies through the platform and haat routes it
 * (in-app + email) to the buyer's account.
 *
 * Lifecycle: open → responded | declined. The seller's reply lives on the
 * same row (price / lead time / note) so the buyer's view is a single read.
 */

import { relations } from "drizzle-orm";
import { bigint, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { primaryId, quoteRequestStatusEnum, timestamps } from "./_shared";
import { products } from "./products";
import { sellers } from "./sellers";
import { users } from "./users";

export const productQuoteRequests = pgTable(
  "product_quote_requests",
  {
    id: primaryId(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sellerId: uuid("seller_id")
      .notNull()
      .references(() => sellers.id, { onDelete: "cascade" }),
    buyerUserId: uuid("buyer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    // Buyer's ask. No phone/email — routing is account-based.
    quantity: integer("quantity").notNull(),
    note: text("note"), // custom instructions / context

    status: quoteRequestStatusEnum("status").notNull().default("open"),

    // Seller's reply (set when status → responded).
    sellerResponseNote: text("seller_response_note"),
    sellerQuotedUnitPriceInr: bigint("seller_quoted_unit_price_inr", { mode: "number" }), // paise
    sellerLeadTimeDays: integer("seller_lead_time_days"),
    respondedAt: timestamp("responded_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    index("pqr_seller_idx").on(t.sellerId),
    index("pqr_buyer_idx").on(t.buyerUserId),
    index("pqr_product_idx").on(t.productId),
  ],
);

export const productQuoteRequestsRelations = relations(productQuoteRequests, ({ one }) => ({
  product: one(products, {
    fields: [productQuoteRequests.productId],
    references: [products.id],
  }),
  seller: one(sellers, {
    fields: [productQuoteRequests.sellerId],
    references: [sellers.id],
  }),
  buyer: one(users, {
    fields: [productQuoteRequests.buyerUserId],
    references: [users.id],
  }),
}));

export type ProductQuoteRequest = typeof productQuoteRequests.$inferSelect;
export type NewProductQuoteRequest = typeof productQuoteRequests.$inferInsert;
