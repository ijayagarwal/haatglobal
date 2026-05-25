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

import { boolean, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { timestamps, userTypeEnum } from "./_shared";

export const users = pgTable(
  "users",
  {
    // Equals the Supabase auth uid (set in the signup Server Action). No ORM
    // FK to auth.users — see _shared.ts note + BACKLOG (P4.C081).
    id: uuid("id").primaryKey(),
    type: userTypeEnum("type").notNull().default("buyer"),
    email: text("email").unique(),
    phone: text("phone").unique(),
    name: text("name"),
    locale: text("locale").notNull().default("en"), // en | hi (1.5) | ar/fr/de/es (2)
    countryCode: text("country_code"), // ISO-3166 alpha-2
    preferredCurrency: text("preferred_currency"),
    marketingOptIn: boolean("marketing_opt_in").notNull().default(false),
    whatsappOptIn: boolean("whatsapp_opt_in").notNull().default(false), // Phase 1.5
    ...timestamps,
  },
  (t) => [index("users_type_idx").on(t.type), index("users_country_idx").on(t.countryCode)],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
