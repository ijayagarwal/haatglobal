/**
 * seller_stories — public-facing artisan story (Spec §14.2 / §B-06).
 *
 * Separate from `sellers` so the marketing surface is loosely coupled from the
 * business/KYC profile. One row per seller (unique FK). `slug` drives the
 * `/sellers/{slug}` public URL.
 *
 * Story freshness: `storyUpdatedAt` lets us surface a small sage dot when a
 * seller refreshes their story within 90 days (Phase 5 trust signal). Default
 * is the row's createdAt.
 *
 * Photos live in Supabase Storage `story/{seller_id}/`; we keep an array of
 * storage paths (small, ordered) instead of a sibling table because the count
 * is small and reads are always full.
 */

import { relations } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { sellers } from "./sellers";

export const sellerStories = pgTable(
  "seller_stories",
  {
    id: primaryId(),
    sellerId: uuid("seller_id")
      .notNull()
      .unique()
      .references(() => sellers.id, { onDelete: "cascade" }),

    slug: text("slug").notNull().unique(),

    craft: text("craft"),
    bio: text("bio"),
    originStory: text("origin_story"),

    workshopPhotos:
      jsonb("workshop_photos").$type<
        Array<{ path: string; alt?: string; widthPx?: number; heightPx?: number }>
      >(),

    storyUpdatedAt: timestamp("story_updated_at", { withTimezone: true }).defaultNow().notNull(),

    /**
     * Admin curation flag (P6.C019). When set, the seller story is
     * pinned to the homepage "From the haat" strip ahead of any
     * unfeatured stories. The homepage loader sorts featuredAt DESC
     * NULLS LAST then storyUpdatedAt DESC, so the most recently
     * promoted story leads.
     */
    featuredAt: timestamp("featured_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    // P6.C023 — supports the homepage "From the haat" strip sort
    // (featuredAt DESC NULLS LAST, storyUpdatedAt DESC).
    index("seller_stories_featured_updated_idx").on(t.featuredAt.desc(), t.storyUpdatedAt.desc()),
  ],
);

export const sellerStoriesRelations = relations(sellerStories, ({ one }) => ({
  seller: one(sellers, {
    fields: [sellerStories.sellerId],
    references: [sellers.id],
  }),
}));

export type SellerStory = typeof sellerStories.$inferSelect;
export type NewSellerStory = typeof sellerStories.$inferInsert;
