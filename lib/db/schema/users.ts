/**
 * users — application profile, 1:1 with Supabase auth.users.
 *
 * Developer Build Spec §14.1.
 *
 * id equals the auth.users id (set at signup in the Server Action). FK with
 * ON DELETE CASCADE keeps profiles in lockstep with auth identities. locale
 * defaults to 'en' (Hindi arrives Phase 1.5; AR/FR/DE/ES Phase 2). whatsapp
 * columns exist now for forward-compat but stay unused until Phase 1.5.
 */

import { boolean, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { buyerKindEnum, timestamps, userTypeEnum } from "./_shared";

export const users = pgTable(
  "users",
  {
    // Equals the Supabase auth uid (set in the signup Server Action). No ORM
    // FK to auth.users — see _shared.ts note + BACKLOG (P4.C081).
    id: uuid("id").primaryKey(),
    type: userTypeEnum("type").notNull().default("buyer"),
    // Buyer sub-type chosen at signup (individual vs business). Only
    // meaningful when type=buyer; business buyers may also have an optional
    // buyer_business_profiles row. Default individual keeps signup simple.
    buyerKind: buyerKindEnum("buyer_kind").notNull().default("individual"),
    // When the buyer explicitly chose individual vs business (at signup or
    // via the one-time prompt). NULL = never asked → we prompt once. Lets us
    // distinguish "chose individual" from the default for users who came in
    // through login / OAuth without the signup form.
    buyerKindChosenAt: timestamp("buyer_kind_chosen_at", { withTimezone: true }),
    email: text("email").unique(),
    phone: text("phone").unique(),
    name: text("name"),
    locale: text("locale").notNull().default("en"), // en | hi (1.5) | ar/fr/de/es (2)
    countryCode: text("country_code"), // ISO-3166 alpha-2
    preferredCurrency: text("preferred_currency"),
    marketingOptIn: boolean("marketing_opt_in").notNull().default(false),
    // Personal invite code, minted lazily the first time the buyer opens
    // /account/referrals. Nullable because most accounts never ask for one,
    // and a column full of unused codes is a column full of noise.
    referralCode: text("referral_code").unique(),
    whatsappOptIn: boolean("whatsapp_opt_in").notNull().default(false), // Phase 1.5
    /** Wishlist price-drop alerts (P5.C067). Default on — buyers
     *  who saved a product expect to hear when it gets cheaper. */
    priceDropOptIn: boolean("price_drop_opt_in").notNull().default(true),
    /** Back-in-stock alerts the buyer asked for on a sold-out
     *  variant (P5.C068). Default on — these are explicit asks, so
     *  saying no by default would lose the prompt. */
    backInStockOptIn: boolean("back_in_stock_opt_in").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("users_type_idx").on(t.type), index("users_country_idx").on(t.countryCode)],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
