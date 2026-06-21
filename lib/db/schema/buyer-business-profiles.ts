/**
 * buyer_business_profiles — optional business details for business buyers.
 *
 * A buyer who picks "business" at signup may fill these (all optional, to
 * keep onboarding light). One row per user. Distinct from the seller-side
 * b2b-profiles; this is purely buyer-facing context for bulk sourcing.
 */

import { relations } from "drizzle-orm";
import { pgTable, text, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { users } from "./users";

export const buyerBusinessProfiles = pgTable("buyer_business_profiles", {
  id: primaryId(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  businessName: text("business_name"),
  headquartersCountry: text("headquarters_country"),
  registrationNumber: text("registration_number"),
  website: text("website"),
  businessEmail: text("business_email"),
  ...timestamps,
});

export const buyerBusinessProfilesRelations = relations(buyerBusinessProfiles, ({ one }) => ({
  user: one(users, {
    fields: [buyerBusinessProfiles.userId],
    references: [users.id],
  }),
}));

export type BuyerBusinessProfile = typeof buyerBusinessProfiles.$inferSelect;
export type NewBuyerBusinessProfile = typeof buyerBusinessProfiles.$inferInsert;
