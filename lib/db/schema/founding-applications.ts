/**
 * founding_applications — applications to "The First Hundred".
 *
 * haat is selecting a first cohort of one hundred Indian makers to take
 * global. This table holds the applications.
 *
 * Deliberately NOT the sellers table. An applicant is not a seller: most will
 * never become one, they have no account, no KYC, and no listings. Writing
 * them into `sellers` would poison every seller count, tier rollup, and
 * review queue in the product with people who have only filled in a form.
 * When an application is accepted, the applicant goes through normal seller
 * onboarding and `linkedSellerId` ties the two records together.
 *
 * Almost every field is an enum band rather than a free number. "What is your
 * monthly revenue" answered as a text box produces "~2-3L", "250000/-",
 * "depends on season" and is unfilterable; answered as a band it sorts, and
 * shortlisting a hundred out of a few thousand is a filtering problem.
 */

import { relations } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { sellers } from "./sellers";
import { users } from "./users";

/** What kind of outfit is applying. Drives which cohort slot they compete for. */
export const applicantKindEnum = pgEnum("applicant_kind", [
  "artisan",
  "family_workshop",
  "cooperative",
  "d2c_brand",
  "exporter",
]);

/** Units the applicant can produce in a month, as a band. */
export const productionBandEnum = pgEnum("production_band", [
  "under_50",
  "50_200",
  "200_1000",
  "1000_plus",
]);

/** Monthly revenue in INR, as a band. */
export const revenueBandEnum = pgEnum("revenue_band", [
  "pre_revenue",
  "under_1l",
  "1l_5l",
  "5l_25l",
  "25l_plus",
]);

/** How much cross-border selling the applicant already does. */
export const exportExperienceEnum = pgEnum("export_experience", [
  "never",
  "occasionally",
  "regularly",
]);

/**
 * Review pipeline.
 *
 * `selected` means in the hundred. `waitlisted` is a real state and not a
 * polite decline — a cohort of a hundred will lose people to attrition and
 * the next-best applicant should be reachable without re-running review.
 */
export const applicationStatusEnum = pgEnum("application_status", [
  "new",
  "reviewing",
  "shortlisted",
  "selected",
  "waitlisted",
  "declined",
  "withdrawn",
]);

export const foundingApplications = pgTable(
  "founding_applications",
  {
    id: primaryId(),

    // --- Who ---
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull(),

    // --- The business ---
    brandName: text("brand_name").notNull(),
    applicantKind: applicantKindEnum("applicant_kind").notNull(),
    city: text("city").notNull(),
    state: text("state").notNull(),
    /** Primary category slug, matched against the live taxonomy where possible. */
    categoryPrimary: text("category_primary").notNull(),
    yearsMaking: integer("years_making"),
    teamSize: integer("team_size"),

    // --- Presence. All optional: a workshop with no website is exactly the
    //     kind of applicant this programme exists for. ---
    website: text("website"),
    instagram: text("instagram"),
    otherPlatforms: text("other_platforms"),

    // --- Scale + readiness ---
    productionBand: productionBandEnum("production_band").notNull(),
    revenueBand: revenueBandEnum("revenue_band"),
    exportExperience: exportExperienceEnum("export_experience").notNull(),
    hasGst: boolean("has_gst").notNull().default(false),
    hasIec: boolean("has_iec").notNull().default(false),
    /**
     * Whether they can put a sample in the post this month. The single most
     * predictive answer on the form: a maker who cannot ship one box cannot
     * fulfil an international order, whatever else is true of them.
     */
    canShipSamples: boolean("can_ship_samples").notNull().default(false),

    // --- In their words ---
    productStory: text("product_story").notNull(),
    whyHaat: text("why_haat"),
    referralSource: text("referral_source"),

    // --- Review ---
    status: applicationStatusEnum("status").notNull().default("new"),
    /** 1–5, reviewer's own read. Null until someone scores it. */
    adminScore: integer("admin_score"),
    adminNote: text("admin_note"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** Set once an accepted applicant completes seller onboarding. */
    linkedSellerId: uuid("linked_seller_id").references(() => sellers.id, {
      onDelete: "set null",
    }),

    ...timestamps,
  },
  (t) => [
    // The review queue: status first, then oldest-waiting, because an
    // applicant who has been sitting in `new` longest is the one owed an
    // answer.
    index("founding_applications_status_created_idx").on(t.status, t.createdAt),
    // Dedupe + "have they applied before?" lookups from the admin side.
    index("founding_applications_email_idx").on(t.email),
  ],
);

export const foundingApplicationsRelations = relations(foundingApplications, ({ one }) => ({
  reviewedBy: one(users, {
    fields: [foundingApplications.reviewedByUserId],
    references: [users.id],
  }),
  linkedSeller: one(sellers, {
    fields: [foundingApplications.linkedSellerId],
    references: [sellers.id],
  }),
}));

export type FoundingApplication = typeof foundingApplications.$inferSelect;
export type NewFoundingApplication = typeof foundingApplications.$inferInsert;
