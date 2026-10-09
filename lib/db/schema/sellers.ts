/**
 * sellers — seller business profile + trust/performance rollups.
 *
 * Developer Build Spec §14.2.
 *
 * One row per seller user_id. tier is derived (lib/seller/tier.ts, P2.C032)
 * but persisted for fast reads. The rollup metrics (trust_score, rates,
 * totals) are recomputed by jobs (P4) and on relevant events. onboarded_by
 * is set when a field rep onboards the seller on her behalf (§7.2).
 */

import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import {
  businessTypeEnum,
  onboardingMethodEnum,
  primaryId,
  sellerTierEnum,
  timestamps,
} from "./_shared";
import { bankAccounts } from "./bank-accounts";
import { users } from "./users";

export const sellers = pgTable(
  "sellers",
  {
    id: primaryId(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    businessName: text("business_name"),
    businessType: businessTypeEnum("business_type"),
    tier: sellerTierEnum("tier").notNull().default("new"),

    // Identity / compliance documents
    gstNumber: text("gst_number"),
    iecCode: text("iec_code"),
    /** Stored ENCRYPTED at rest via envelope encryption (P4.C081).
     *  Read back through lib/crypto.decryptField only when audit /
     *  admin tooling needs the cleartext; never surface raw in UI. */
    panNumber: text("pan_number"),
    panVerified: boolean("pan_verified").notNull().default(false),
    aadhaarVerified: boolean("aadhaar_verified").notNull().default(false),
    gstVerified: boolean("gst_verified").notNull().default(false),
    iecVerified: boolean("iec_verified").notNull().default(false),

    bankAccountId: uuid("bank_account_id").references(() => bankAccounts.id, {
      onDelete: "set null",
    }),

    // RazorpayX-side fund account id (e.g. "fa_xxxxx"). Created during
    // bank verification + ownership confirmation; required before this
    // seller can receive a payout. NULL means the daily payout batch
    // skips them + writes a "missing_fund_account" log line for ops.
    // The full onboarding flow (contact creation + fund-account
    // verification webhook) wires in P4.C075 / P6.C014.
    razorpayxFundAccountId: text("razorpayx_fund_account_id"),
    // RazorpayX contact the fund account above hangs off. Created on demand
    // from the seller's verified bank details the first time an admin pays
    // them through RazorpayX (lib/payouts/fund-account.ts).
    razorpayxContactId: text("razorpayx_contact_id"),

    // Export-compliance checklist (P5.C076-079). IEC + GST are
    // captured during signup (iecVerified / gstVerified above);
    // these three additional items aren't externally-verifiable so
    // the seller "marks done" via /seller/compliance.
    /** GST Letter of Undertaking on file — required for
     *  zero-rated exports. Self-attested per the haat compliance
     *  wizard; admin spot-checks the upload artefact. */
    gstLutOnFile: boolean("gst_lut_on_file").notNull().default(false),
    /** Authorized Dealer code issued by the seller's bank. Maps
     *  the seller to a specific bank branch for FEMA filings. */
    adCode: text("ad_code"),
    /** Set when the seller confirms their bank can credit INR
     *  against foreign-currency remittances (FEMA-ready). */
    bankFemaReady: boolean("bank_fema_ready").notNull().default(false),

    // Location
    city: text("city"),
    state: text("state"),
    pincode: text("pincode"),

    // Catalogue positioning
    categoryPrimary: text("category_primary"),
    categorySecondary: text("category_secondary").array(),
    languagesSpoken: text("languages_spoken").array(),

    // Reach / online presence — collected at onboarding so the team
    // understands a seller's export-readiness + existing channels. All
    // optional (nullable); surfaced to admins on the seller detail page.
    shipsInternationally: boolean("ships_internationally"),
    socialLinks: text("social_links"),
    otherPlatforms: text("other_platforms"),

    // Onboarding provenance
    onboardingMethod: onboardingMethodEnum("onboarding_method").notNull().default("web_self"),
    onboardedByUserId: uuid("onboarded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),

    storyPublished: boolean("story_published").notNull().default(false),

    // First-completion timestamp — set when the seller reaches
    // /seller/signup/complete with the bank step verified. Drives the
    // celebration banner + once-only side effects (email, audit log).
    onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),

    // Admin verification gate. A seller can finish onboarding + prepare
    // listings, but cannot PUBLISH until an admin approves the account.
    // NULL = pending review. Backfilled to now() for sellers predating this
    // gate so live shops aren't disrupted (migration 0041). adminReviewNote
    // holds the admin's note on approve / hold.
    adminApprovedAt: timestamp("admin_approved_at", { withTimezone: true }),
    /** INTERNAL. Admin-to-admin commentary. Never rendered on a seller
     *  surface — notes written before the seller-facing field existed were
     *  composed on the assumption nobody outside the team would read them,
     *  and retroactively publishing them would break that assumption. */
    adminReviewNote: text("admin_review_note"),
    /** SELLER-VISIBLE. What the reviewer wants the seller to do or know —
     *  "your PAN scan is cut off at the edge", "we need the GST certificate
     *  in the business name". Rendered on the seller dashboard. Kept as a
     *  separate column from adminReviewNote precisely so that internal and
     *  external audiences can never be confused for one another. */
    reviewNoteForSeller: text("review_note_for_seller"),
    /** When reviewNoteForSeller was last written — the seller sees the date
     *  so a stale note is recognisable as stale. */
    reviewNoteForSellerAt: timestamp("review_note_for_seller_at", { withTimezone: true }),

    // Rollup metrics (recomputed by jobs/events)
    trustScore: integer("trust_score"), // 0–100
    onTimeDeliveryRate: doublePrecision("on_time_delivery_rate"),
    refundRate: doublePrecision("refund_rate"),
    avgRating: doublePrecision("avg_rating"),
    totalOrders: integer("total_orders").notNull().default(0),
    totalGmvInr: bigint("total_gmv_inr", { mode: "number" }).notNull().default(0),

    // Tier-demotion 7-day warning (P5.C013). When the rollup recompute
    // says the seller no longer qualifies for their current tier, we
    // write tierDemotionWarnedAt + tierDemotionWarnedTo and email
    // them. The hourly demotion cron checks for warned >= 7d and the
    // re-evaluation still says demote → applies. If the seller fixes
    // the issue during the window, both columns clear.
    tierDemotionWarnedAt: timestamp("tier_demotion_warned_at", { withTimezone: true }),
    tierDemotionWarnedTo: sellerTierEnum("tier_demotion_warned_to"),

    // Admin tier override (P6.C003). When set, the automatic tier
    // evaluator skips this seller — manually-pinned tiers stick
    // until the admin clears the override. Recorded reason + stamp
    // for the audit trail.
    tierOverrideReason: text("tier_override_reason"),
    tierOverrideAt: timestamp("tier_override_at", { withTimezone: true }),

    // Account suspension (P6.C003). Suspended sellers can't accept
    // new orders + their listings hide from the storefront. The
    // suspend action audit-logs by, when, and why.
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    suspendedReason: text("suspended_reason"),

    ...timestamps,
  },
  (t) => [
    index("sellers_tier_idx").on(t.tier),
    index("sellers_category_idx").on(t.categoryPrimary),
    index("sellers_state_idx").on(t.state),
  ],
);

export const sellersRelations = relations(sellers, ({ one }) => ({
  user: one(users, {
    fields: [sellers.userId],
    references: [users.id],
  }),
  bankAccount: one(bankAccounts, {
    fields: [sellers.bankAccountId],
    references: [bankAccounts.id],
  }),
  onboardedBy: one(users, {
    fields: [sellers.onboardedByUserId],
    references: [users.id],
    relationName: "onboarded_by",
  }),
}));

export type Seller = typeof sellers.$inferSelect;
export type NewSeller = typeof sellers.$inferInsert;
