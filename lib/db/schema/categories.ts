/**
 * categories — curated primary taxonomy (Spec §7.1 Step 2 / §14.3).
 *
 * A small, hand-curated set (12 primary categories at MVP). Not user-editable.
 * Sellers pick a primary category at signup; products reference a category at
 * publish time. Sub-categories are intentionally deferred — taxonomy depth
 * adds confusion before there's enough catalogue to need it.
 *
 * `slug` drives buyer-facing URLs (`/c/{slug}`). `position` orders the grid on
 * `/c` and surfaces. `parentId` is nullable now so we can add a hierarchy
 * later without a schema migration. `iconName` is a Phosphor name —
 * presentation lives in components, not in the DB.
 *
 * Seeded by `scripts/seed-categories.ts`. Idempotent: upserts by slug.
 */

import { boolean, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";

export const categories = pgTable(
  "categories",
  {
    id: primaryId(),
    slug: text("slug").notNull().unique(),
    nameEn: text("name_en").notNull(),
    descriptionEn: text("description_en"),
    iconName: text("icon_name"),
    heroImage: text("hero_image"),
    position: integer("position").notNull().default(0),
    parentId: uuid("parent_id"),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    index("categories_position_idx").on(t.position),
    index("categories_active_idx").on(t.active),
  ],
);

export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
