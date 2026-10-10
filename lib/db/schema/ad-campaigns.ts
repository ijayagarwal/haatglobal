/**
 * ad_campaigns — haat Ads: campaigns haat's ads team runs on a seller's
 * behalf (Instagram/Facebook, Google, Pinterest, YouTube, creators, haat's
 * own features). Many makers want ads but have no ad account, no card that
 * works on the platforms, and no time to learn them; the team does it all.
 *
 * Lifecycle (lib/ads/rules.ts holds the transitions):
 *
 *   requested → in_review → proposed → approved → live → completed
 *        └──────────┴───────────┴────→ declined (by haat, with a reason)
 *        └──────────┴───────────┘────→ cancelled (by the seller, before launch)
 *
 * The seller funds the ad budget; haat's management fee and any haat
 * co-investment are snapshotted from platform settings when the request is
 * made, so a later settings change never rewrites an agreed deal. Money is
 * paise; rates are basis points.
 */

import { relations } from "drizzle-orm";
import {
  bigint,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { sellers } from "./sellers";
import { users } from "./users";

export const adCampaignStatusEnum = pgEnum("ad_campaign_status", [
  "requested", // seller asked; nobody has picked it up yet
  "in_review", // the ads team is working on a plan (may call the seller)
  "proposed", // plan + budget sent; waiting for the seller to approve
  "approved", // seller approved; waiting on budget payment / launch
  "live", // ads running
  "completed", // ran its course; results on file
  "declined", // haat can't run it (reason shown to the seller)
  "cancelled", // the seller withdrew before launch
]);

export const adCampaignGoalEnum = pgEnum("ad_campaign_goal", [
  "sales", // more orders on pieces already listed
  "visibility", // grow the maker's name / followers
  "new_market", // break into a specific country
  "festive", // a festival push (Navratri, Diwali, Eid, Christmas…)
  "launch", // a new collection
]);

export const adCampaigns = pgTable(
  "ad_campaigns",
  {
    id: primaryId(),
    /** Short human reference (ADS-7K3F9Q) — support calls, UTM tags. */
    code: text("code").notNull(),
    sellerId: uuid("seller_id")
      .notNull()
      .references(() => sellers.id, { onDelete: "cascade" }),
    requestedByUserId: uuid("requested_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    status: adCampaignStatusEnum("status").notNull().default("requested"),

    // ---- The request -------------------------------------------------------
    goal: adCampaignGoalEnum("goal").notNull(),
    /** Channel keys from lib/ads/rules.ts AD_CHANNELS. */
    channels: text("channels").array().notNull(),
    /** ISO country codes to target. */
    markets: text("markets").array().notNull(),
    /** The seller's own published listings to promote. */
    productIds: uuid("product_ids").array().notNull(),
    /** Ad spend the seller wants per month (paise). */
    monthlyBudgetInrMinor: bigint("monthly_budget_inr_minor", { mode: "number" }).notNull(),
    durationDays: integer("duration_days").notNull(),
    preferredStartOn: date("preferred_start_on"),
    contactMethod: text("contact_method"), // whatsapp | call | email
    contactPhone: text("contact_phone"),
    sellerNote: text("seller_note"),
    /** Terms at request time (platform_settings.ads), so the deal can't drift. */
    managementFeeBps: integer("management_fee_bps").notNull(),
    coInvestBps: integer("co_invest_bps").notNull().default(0),

    // ---- haat's plan -------------------------------------------------------
    planText: text("plan_text"),
    /** Total ad spend for the whole campaign, agreed in the plan (paise). */
    proposedBudgetInrMinor: bigint("proposed_budget_inr_minor", { mode: "number" }),
    proposedFeeInrMinor: bigint("proposed_fee_inr_minor", { mode: "number" }),
    startsOn: date("starts_on"),
    endsOn: date("ends_on"),
    proposedAt: timestamp("proposed_at", { withTimezone: true }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),

    // ---- Payment (recorded by an admin) ------------------------------------
    amountPaidInrMinor: bigint("amount_paid_inr_minor", { mode: "number" }),
    paymentRef: text("payment_ref"),
    paidAt: timestamp("paid_at", { withTimezone: true }),

    // ---- Results (from the ad platforms, entered by the team) --------------
    spendInrMinor: bigint("spend_inr_minor", { mode: "number" }),
    impressions: integer("impressions"),
    clicks: integer("clicks"),
    orders: integer("orders"),
    salesInrMinor: bigint("sales_inr_minor", { mode: "number" }),
    resultsNote: text("results_note"),
    resultsUpdatedAt: timestamp("results_updated_at", { withTimezone: true }),

    // ---- Housekeeping ------------------------------------------------------
    /** Shown to the seller when haat declines. */
    declineReason: text("decline_reason"),
    /** Internal to the ads team; never shown to the seller. */
    adminNote: text("admin_note"),
    liveAt: timestamp("live_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    uniqueIndex("ad_campaigns_code_uniq").on(t.code),
    index("ad_campaigns_seller_idx").on(t.sellerId),
    index("ad_campaigns_status_idx").on(t.status),
  ],
);

export const adCampaignsRelations = relations(adCampaigns, ({ one }) => ({
  seller: one(sellers, { fields: [adCampaigns.sellerId], references: [sellers.id] }),
}));

export type AdCampaign = typeof adCampaigns.$inferSelect;
export type NewAdCampaign = typeof adCampaigns.$inferInsert;
export type AdCampaignStatus = (typeof adCampaignStatusEnum.enumValues)[number];
export type AdCampaignGoal = (typeof adCampaignGoalEnum.enumValues)[number];
