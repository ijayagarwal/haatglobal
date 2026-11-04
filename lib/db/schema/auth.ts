/**
 * auth_* — Better Auth's tables (ADR-014), used when AUTH_PROVIDER=haat.
 *
 * Better Auth addresses every table by its model name and every column by
 * the property name below, so the property names are Better Auth's own field
 * names (camelCase) and only the SQL names are snake_case. lib/auth/
 * better-auth.ts maps model → table; its schema check refuses to serve auth
 * requests if these drift from what Better Auth writes.
 *
 * auth_users.id is the same uuid as public.users.id for the same person:
 * imported Supabase users keep their auth uid, and new users get a fresh
 * gen_random_uuid() that ensureProfile copies into public.users. No FK runs
 * between the two — five legacy profiles have no auth row, and the profile is
 * written after the auth user exists.
 *
 * Every id defaults to gen_random_uuid(): Better Auth runs with
 * generateId "uuid", so Postgres mints the ids.
 */

import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const authId = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);

const authTimestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
};

export const authUsers = pgTable("auth_users", {
  id: authId(),
  // Better Auth requires a name; magic-link and seller sign-ups have none, so
  // they store "". The profile name lives in public.users.
  name: text("name").notNull().default(""),
  // Stored lowercased by Better Auth (and by the Supabase import).
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  // "seller" when the account was opened from the seller signup. Set
  // server-side only (Better Auth input: false); drives the seller-resume
  // redirect after email confirmation, like Supabase's user_metadata.intent.
  intent: text("intent"),
  ...authTimestamps,
});

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: authId(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    ...authTimestamps,
  },
  (t) => [index("auth_sessions_user_idx").on(t.userId)],
);

export const authAccounts = pgTable(
  "auth_accounts",
  {
    id: authId(),
    // Provider-side id: the Google `sub`, or the user id itself for the
    // "credential" (password) account.
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    // Scrypt "salt:key" for new passwords; imported Supabase bcrypt hashes
    // ($2a$/$2b$/$2y$) until their owner next signs in (lib/auth/password.ts).
    password: text("password"),
    ...authTimestamps,
  },
  (t) => [
    index("auth_accounts_user_idx").on(t.userId),
    // One identity can belong to one user only.
    uniqueIndex("auth_accounts_provider_account_uniq").on(t.providerId, t.accountId),
  ],
);

export const authVerifications = pgTable(
  "auth_verifications",
  {
    id: authId(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...authTimestamps,
  },
  (t) => [index("auth_verifications_identifier_idx").on(t.identifier)],
);

/** Database-backed rate-limit counters — serverless-safe, unlike memory. */
export const authRateLimits = pgTable("auth_rate_limits", {
  id: authId(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  // Epoch milliseconds.
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export type AuthUserRow = typeof authUsers.$inferSelect;
export type AuthAccountRow = typeof authAccounts.$inferSelect;
