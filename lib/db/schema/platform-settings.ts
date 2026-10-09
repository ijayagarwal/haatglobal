/**
 * platform_settings — the business levers an admin changes without a deploy.
 *
 * One row per settings SECTION (pricing, ambassadors, payouts, shipping),
 * the value a jsonb document. The shape of each document, its defaults and
 * its validation live in code (lib/settings/schema.ts): a row that is
 * missing, partial or malformed falls back to the coded defaults field by
 * field, so a bad edit can never take checkout down.
 *
 * Why not columns: these levers are few, change rarely, and each section is
 * read whole. A key/value table keeps adding a lever a code change, not a
 * migration, while the zod schema keeps every value typed and bounded.
 *
 * Every write is audit-logged by the saving action (who, when, before/after).
 */

import { jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./_shared";
import { users } from "./users";

export const platformSettings = pgTable("platform_settings", {
  /** Section name — "pricing" | "ambassadors" | "payouts" | "shipping". */
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  ...timestamps,
});

export type PlatformSetting = typeof platformSettings.$inferSelect;
