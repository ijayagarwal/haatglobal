/**
 * b2b_profiles — business buyer accounts. Build Spec §9, Plan P5.C016.
 *
 * One row per `users.id` where `users.type = 'b2b_buyer'`. Stores the
 * business identity sellers see when an RFQ matches them (after the
 * buyer accepts a quote — pre-accept, the seller sees a masked
 * profile per P5.C019).
 *
 * `registrationNumber` is country-specific (US EIN, IN CIN, DE
 * Handelsregister number, etc.) — we don't validate format at MVP;
 * a CA-style verification step lands when DGFT integration ships.
 *
 * `sourcingInterests` carries the onboarding wizard's answers:
 *   • categories: the curated taxonomy slugs the buyer is sourcing
 *   • typicalQuantityBand: "small" | "medium" | "large" | "container"
 *   • targetMarkets: ISO-3166 alpha-2 codes of countries they sell into
 *
 * Storing as jsonb keeps the wizard nimble — additional questions
 * later don't need a migration.
 */

import { relations } from "drizzle-orm";
import { boolean, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { users } from "./users";

export type B2BSourcingInterests = {
  categories: string[];
  typicalQuantityBand: "small" | "medium" | "large" | "container";
  targetMarkets: string[];
  notes?: string;
};

export const b2bProfiles = pgTable(
  "b2b_profiles",
  {
    id: primaryId(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),

    businessName: text("business_name").notNull(),
    /** ISO-3166 alpha-2 of the business's registered HQ. */
    country: text("country").notNull(),
    /** Country-specific registration number (EIN / CIN / VAT / …). */
    registrationNumber: text("registration_number"),
    /** Public-facing website; optional. */
    website: text("website"),

    /** Business email — separate from users.email, which is the
     *  personal auth identity. Verified via a magic link sent on
     *  registration submit. */
    businessEmail: text("business_email").notNull(),
    businessEmailVerifiedAt: timestamp("business_email_verified_at", { withTimezone: true }),

    sourcingInterests: jsonb("sourcing_interests").$type<B2BSourcingInterests>(),

    /** Onboarding wizard completion flag. The dashboard nudges
     *  buyers who haven't finished it; sellers see a "still
     *  finishing setup" hint on RFQs from incomplete profiles. */
    onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),

    /** Soft-suspend hook for admin abuse handling. */
    suspended: boolean("suspended").notNull().default(false),

    ...timestamps,
  },
  (t) => [index("b2b_profiles_country_idx").on(t.country)],
);

export const b2bProfilesRelations = relations(b2bProfiles, ({ one }) => ({
  user: one(users, { fields: [b2bProfiles.userId], references: [users.id] }),
}));

export type B2BProfile = typeof b2bProfiles.$inferSelect;
export type NewB2BProfile = typeof b2bProfiles.$inferInsert;
