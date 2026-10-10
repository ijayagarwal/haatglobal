/**
 * Ambassadors of haat — the affiliate + resale programme.
 *
 * An ambassador earns two ways (lib/ambassadors):
 *
 *   share & earn   Every piece a buyer orders through their link earns a
 *                  commission on the SELLER'S price (15% by default — paid
 *                  out of haat's 25% margin, never out of the seller's
 *                  price or the buyer's pocket).
 *   resell         Meesho-style: they set their own price above haat's for a
 *                  piece and share a resale link. Their buyer pays that price
 *                  on haat — haat collects, ships, handles customs and buyer
 *                  protection — and the ambassador earns their margin on top
 *                  of the commission. No stock, no money handling, no
 *                  shipping for the ambassador.
 *
 * Tables:
 *   ambassadors            one per person; application + status + payout details
 *   ambassador_clicks      link visits (counts only; no buyer PII)
 *   resale_links           an ambassador's price for one product
 *   ambassador_earnings    one row per (order line, kind) — the ledger
 *   ambassador_payouts     money actually sent to an ambassador
 *
 * Earnings walk pending → approved → paid. They're pending while the order is
 * in escrow, approved when that seller's escrow releases (delivered + the
 * buyer's window passed without a refund), paid when included in a payout,
 * and reversed if the order is cancelled or refunded before payout.
 */

import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { orderItems } from "./order-items";
import { orders } from "./orders";
import { products } from "./products";
import { sellers } from "./sellers";
import { users } from "./users";

export const ambassadorStatusEnum = pgEnum("ambassador_status", [
  "pending", // applied, awaiting review
  "active", // approved — links attribute, earnings accrue
  "paused", // temporarily off (by admin); links still resolve, nothing accrues
  "rejected",
]);

export const ambassadorPayoutMethodEnum = pgEnum("ambassador_payout_method", [
  "bank_in", // Indian bank account (NEFT/IMPS)
  "upi", // Indian UPI id
  "paypal", // ambassadors outside India
]);

export const ambassadorEarningKindEnum = pgEnum("ambassador_earning_kind", [
  "commission", // % of the seller's price on a referred order line
  "resale_margin", // the reseller's own margin on a resale-link order line
  "adjustment", // manual credit/debit by an admin (always with a note)
]);

export const ambassadorEarningStatusEnum = pgEnum("ambassador_earning_status", [
  "pending",
  "approved",
  "paid",
  "reversed",
]);

export const ambassadors = pgTable(
  "ambassadors",
  {
    id: primaryId(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Public, shareable code (uppercase, unambiguous alphabet) — in every link. */
    code: text("code").notNull(),
    status: ambassadorStatusEnum("status").notNull().default("pending"),

    // ---- Application -----------------------------------------------------
    displayName: text("display_name").notNull(),
    countryCode: text("country_code"),
    city: text("city"),
    /** Where they'll share: instagram | youtube | whatsapp | blog | store | community | other */
    channels: text("channels").array().notNull().default([]),
    /** under_1k | 1k_10k | 10k_100k | 100k_plus */
    audienceSize: text("audience_size"),
    /** Profile / channel links, free text. */
    profileLinks: text("profile_links"),
    /** How they plan to share haat — read by the reviewer. */
    pitch: text("pitch"),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }).notNull(),

    // ---- Decision ----------------------------------------------------------
    /** Per-ambassador commission override (bps); NULL = programme default. */
    commissionBpsOverride: integer("commission_bps_override"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** INTERNAL reviewer note — never shown to the ambassador. */
    adminNote: text("admin_note"),
    /** Shown to the applicant when rejected or paused. */
    messageToAmbassador: text("message_to_ambassador"),

    // ---- Payout details (sensitive fields encrypted, lib/crypto) -----------
    payoutMethod: ambassadorPayoutMethodEnum("payout_method"),
    payoutAccountName: text("payout_account_name"),
    payoutIfsc: text("payout_ifsc"),
    payoutAccountNumberEncrypted: text("payout_account_number_encrypted"),
    payoutAccountLast4: text("payout_account_last4"),
    payoutUpiId: text("payout_upi_id"),
    payoutPaypalEmail: text("payout_paypal_email"),
    /** Indian PAN, for TDS on commission (s.194H). Encrypted. Optional. */
    payoutPanEncrypted: text("payout_pan_encrypted"),
    payoutDetailsUpdatedAt: timestamp("payout_details_updated_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    uniqueIndex("ambassadors_code_idx").on(t.code),
    index("ambassadors_status_idx").on(t.status),
  ],
);

export const resaleLinks = pgTable(
  "resale_links",
  {
    id: primaryId(),
    ambassadorId: uuid("ambassador_id")
      .notNull()
      .references(() => ambassadors.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    /**
     * URL code: `${ambassadorCode}-${suffix}` (e.g. PRIYA7K-8F2K). Carrying
     * the ambassador code lets the edge proxy set the attribution cookie
     * from the URL alone, without a database read.
     */
    code: text("code").notNull(),
    /**
     * The reseller's margin per unit, INR paise, ON TOP of haat's list price.
     * Stored as a margin (not a final price) so a seller's price change
     * moves the resale price with it instead of eating the reseller's margin.
     */
    marginInrMinor: bigint("margin_inr_minor", { mode: "number" }).notNull(),
    /** The reseller's own line to their buyer, shown on the resale page. */
    note: text("note"),
    active: boolean("active").notNull().default(true),
    viewCount: integer("view_count").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("resale_links_code_idx").on(t.code),
    // One resale price per ambassador per product — editing updates it.
    uniqueIndex("resale_links_ambassador_product_idx").on(t.ambassadorId, t.productId),
    index("resale_links_product_idx").on(t.productId),
  ],
);

export const ambassadorClicks = pgTable(
  "ambassador_clicks",
  {
    id: primaryId(),
    ambassadorId: uuid("ambassador_id")
      .notNull()
      .references(() => ambassadors.id, { onDelete: "cascade" }),
    resaleLinkId: uuid("resale_link_id").references(() => resaleLinks.id, {
      onDelete: "set null",
    }),
    /** Path the visitor landed on (no query string). */
    landingPath: text("landing_path"),
    /** Visitor country from the edge geo header, if any. */
    country: text("country"),
    ...timestamps,
  },
  (t) => [index("ambassador_clicks_ambassador_created_idx").on(t.ambassadorId, t.createdAt)],
);

export const ambassadorPayouts = pgTable(
  "ambassador_payouts",
  {
    id: primaryId(),
    ambassadorId: uuid("ambassador_id")
      .notNull()
      .references(() => ambassadors.id, { onDelete: "cascade" }),
    /** Gross earnings settled by this payout, INR paise. */
    amountInrMinor: bigint("amount_inr_minor", { mode: "number" }).notNull(),
    /** Tax deducted at source (Indian residents, s.194H), INR paise. */
    tdsInrMinor: bigint("tds_inr_minor", { mode: "number" }).notNull().default(0),
    method: ambassadorPayoutMethodEnum("method").notNull(),
    /** Bank UTR / UPI reference / PayPal transaction id. */
    reference: text("reference").notNull(),
    /** For PayPal payouts: what was sent, in that currency (display only). */
    paidCurrency: text("paid_currency"),
    paidAmountMinor: bigint("paid_amount_minor", { mode: "number" }),
    notes: text("notes"),
    paidAt: timestamp("paid_at", { withTimezone: true }).notNull(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    earningIds: jsonb("earning_ids").$type<string[]>().notNull(),
    ...timestamps,
  },
  (t) => [index("ambassador_payouts_ambassador_idx").on(t.ambassadorId, t.paidAt)],
);

export const ambassadorEarnings = pgTable(
  "ambassador_earnings",
  {
    id: primaryId(),
    ambassadorId: uuid("ambassador_id")
      .notNull()
      .references(() => ambassadors.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "cascade" }),
    orderItemId: uuid("order_item_id").references(() => orderItems.id, { onDelete: "set null" }),
    /** Seller whose escrow release approves this earning. */
    sellerId: uuid("seller_id").references(() => sellers.id, { onDelete: "set null" }),
    resaleLinkId: uuid("resale_link_id").references(() => resaleLinks.id, {
      onDelete: "set null",
    }),
    kind: ambassadorEarningKindEnum("kind").notNull(),
    /** What the rate was applied to (commission: seller price × qty after
     *  any discount share), INR paise. */
    baseInrMinor: bigint("base_inr_minor", { mode: "number" }),
    rateBps: integer("rate_bps"),
    amountInrMinor: bigint("amount_inr_minor", { mode: "number" }).notNull(),
    status: ambassadorEarningStatusEnum("status").notNull().default("pending"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    reversedAt: timestamp("reversed_at", { withTimezone: true }),
    reverseReason: text("reverse_reason"),
    /** Adjustments only — why an admin credited/debited. */
    note: text("note"),
    payoutId: uuid("payout_id").references(() => ambassadorPayouts.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    // Idempotency: an order line earns each kind at most once, so a retried
    // createOrder or a replayed hook can't double-credit.
    uniqueIndex("ambassador_earnings_item_kind_idx").on(t.orderItemId, t.kind),
    index("ambassador_earnings_ambassador_status_idx").on(t.ambassadorId, t.status),
    index("ambassador_earnings_order_idx").on(t.orderId),
  ],
);

export const ambassadorsRelations = relations(ambassadors, ({ one, many }) => ({
  user: one(users, { fields: [ambassadors.userId], references: [users.id] }),
  resaleLinks: many(resaleLinks),
  earnings: many(ambassadorEarnings),
}));

export const resaleLinksRelations = relations(resaleLinks, ({ one }) => ({
  ambassador: one(ambassadors, {
    fields: [resaleLinks.ambassadorId],
    references: [ambassadors.id],
  }),
  product: one(products, { fields: [resaleLinks.productId], references: [products.id] }),
}));

export const ambassadorEarningsRelations = relations(ambassadorEarnings, ({ one }) => ({
  ambassador: one(ambassadors, {
    fields: [ambassadorEarnings.ambassadorId],
    references: [ambassadors.id],
  }),
}));

export type Ambassador = typeof ambassadors.$inferSelect;
export type NewAmbassador = typeof ambassadors.$inferInsert;
export type ResaleLink = typeof resaleLinks.$inferSelect;
export type AmbassadorEarning = typeof ambassadorEarnings.$inferSelect;
export type AmbassadorPayout = typeof ambassadorPayouts.$inferSelect;
