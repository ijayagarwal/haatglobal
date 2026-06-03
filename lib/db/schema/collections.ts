/**
 * collections — editorial groupings of products (Build Spec §6.1 / P3.C081-085).
 *
 * Hand-curated at MVP; the CMS-lite admin surface that lets non-engineers
 * create + publish + schedule lands in P6.C016-020. Until then collections
 * are seeded via `scripts/seed-collections.ts`.
 *
 * `isFeatured` drives the homepage hero — there should be at most one
 * `is_featured=true` collection live at any moment (soft contract; the
 * page just picks the most recently updated one if two are flagged).
 *
 * `curatorId` is null for system-curated collections (GI Treasures) and
 * set when a human picks the products (Diwali Edit, Wedding Trousseau).
 * Drives the byline on the detail page when present.
 */

import { relations } from "drizzle-orm";
import { boolean, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { users } from "./users";

export const collections = pgTable(
  "collections",
  {
    id: primaryId(),
    slug: text("slug").notNull().unique(),
    nameEn: text("name_en").notNull(),

    // Editorial copy
    kicker: text("kicker"),
    introEn: text("intro_en"),

    // Hero treatment
    heroImageUrl: text("hero_image_url"),
    heroOverlayTint: text("hero_overlay_tint"), // CSS var or hex

    // Ordering + visibility
    position: integer("position").notNull().default(0),
    isFeatured: boolean("is_featured").notNull().default(false),
    publishedAt: timestamp("published_at", { withTimezone: true }),

    // Curation provenance
    curatorId: uuid("curator_id").references(() => users.id, { onDelete: "set null" }),

    ...timestamps,
  },
  (t) => [
    index("collections_position_idx").on(t.position),
    index("collections_featured_idx").on(t.isFeatured),
    index("collections_published_idx").on(t.publishedAt),
    // P6.C023 — covers the homepage featured-collection probe
    // (WHERE is_featured AND published_at <= now()).
    index("collections_featured_published_idx").on(t.isFeatured, t.publishedAt),
  ],
);

export const collectionsRelations = relations(collections, ({ one }) => ({
  curator: one(users, { fields: [collections.curatorId], references: [users.id] }),
}));

export type Collection = typeof collections.$inferSelect;
export type NewCollection = typeof collections.$inferInsert;
