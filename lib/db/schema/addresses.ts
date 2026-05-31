/**
 * buyer_addresses — saved ship-to addresses per buyer (Build Spec §6 / §14).
 *
 * Authed-only address book. Anonymous buyers fill in the address at
 * checkout each time — the saved book is one of the reasons to sign in.
 *
 * `isDefault` is a partial unique constraint enforced at the app layer
 * (the action sets all-other-default=false in a single transaction
 * before flipping the new one true). Postgres-level enforcement via a
 * unique partial index could be added later; the transactional dance
 * works fine at MVP volume.
 *
 * Distinct from `orders.shipTo` (snapshot at checkout): updating a
 * saved address must NEVER change historical orders. orders.shipTo is
 * jsonb and immutable; addresses are mutable + reusable.
 */

import { boolean, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { users } from "./users";

export const buyerAddresses = pgTable(
  "buyer_addresses",
  {
    id: primaryId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    // Optional human label ("Home", "Mum's place"); falls back to the city
    // in the picker when blank.
    label: text("label"),

    fullName: text("full_name").notNull(),
    line1: text("line1").notNull(),
    line2: text("line2"),
    city: text("city").notNull(),
    region: text("region").notNull(),
    postalCode: text("postal_code").notNull(),
    country: text("country").notNull(), // ISO-3166 alpha-2

    isDefault: boolean("is_default").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("buyer_addresses_user_idx").on(t.userId),
    index("buyer_addresses_default_idx").on(t.userId, t.isDefault),
  ],
);

export type BuyerAddress = typeof buyerAddresses.$inferSelect;
export type NewBuyerAddress = typeof buyerAddresses.$inferInsert;
