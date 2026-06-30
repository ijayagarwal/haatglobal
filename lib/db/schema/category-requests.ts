/**
 * category_requests — buyer demand signals for not-yet-live categories.
 *
 * haat launches with a small set of live categories (lib/categories/live.ts);
 * everything else collects demand here, gathered at /requests. A row is
 * either an upvote for a specific category (categorySlug set, optional note)
 * OR a free-text suggestion for something not in the taxonomy at all
 * (categorySlug null, note set).
 *
 * Dedup: one upvote per (voterKey, categorySlug). voterKey is the signed-in
 * user id, or an anonymous voter cookie. NULL categorySlug rows are distinct
 * under Postgres unique-index semantics, so a voter can leave several
 * free-text suggestions.
 */

import { index, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";

export const categoryRequests = pgTable(
  "category_requests",
  {
    id: primaryId(),
    /** Dedup key — signed-in user id, or an anonymous voter cookie id. */
    voterKey: text("voter_key").notNull(),
    /** Upvoted category slug; NULL for a free-text "something else" suggestion. */
    categorySlug: text("category_slug"),
    /** Optional free text — what specifically the buyer wants. */
    note: text("note"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("category_requests_voter_cat_idx").on(t.voterKey, t.categorySlug),
    index("category_requests_cat_idx").on(t.categorySlug),
  ],
);

export type CategoryRequest = typeof categoryRequests.$inferSelect;
export type NewCategoryRequest = typeof categoryRequests.$inferInsert;
