/**
 * subcategories + category_proposals — seller-proposed taxonomy.
 *
 * The curated taxonomy (lib/categories/subcategories.ts) is static config,
 * which means a shelf India's catalogue actually needs — "Kurtas", "Brass
 * lamps", "Kids ethnic" — could only appear via a code deploy. Sellers hit
 * that wall constantly: the top-level category exists but nothing inside it
 * describes their piece.
 *
 * So:
 *   • `category_proposals` — a seller asks for a new category or shelf. Their
 *     product publishes immediately and carries the proposal id; nothing is
 *     gated on our review.
 *   • `subcategories` — shelves an admin has APPROVED. Read merged with the
 *     static config (lib/categories/subcategory-registry.ts), which is what
 *     makes an approved shelf show up in buyer filters with no deploy.
 *
 * Nothing a seller types reaches a buyer-facing filter until an admin
 * approves it — that's the whole point of the split. Pending proposals are
 * invisible to buyers; the product is not.
 */

import { relations } from "drizzle-orm";
import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { categories } from "./categories";
import { sellers } from "./sellers";
import { users } from "./users";

export const categoryProposalKindEnum = pgEnum("category_proposal_kind", [
  /** A brand-new top-level category (rare — the curated 12 cover most). */
  "category",
  /** A new shelf inside an existing category (the common case). */
  "subcategory",
]);

export const categoryProposalStatusEnum = pgEnum("category_proposal_status", [
  "pending",
  "approved",
  "rejected",
]);

/**
 * Admin-approved shelves. Merged with the static SUBCATEGORIES map at read
 * time; a row here is live in buyer filters the moment it's written.
 */
export const subcategories = pgTable(
  "subcategories",
  {
    id: primaryId(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    /** URL slug, unique within its category (`?sub=` on /c/[slug]). */
    slug: text("slug").notNull(),
    /** Buyer-facing label on the filter chip. */
    label: text("label").notNull(),
    /** Orders the chips; approved shelves sort after the curated ones. */
    position: integer("position").notNull().default(100),
    /** The proposal this grew from — null for admin-created shelves. */
    proposalId: uuid("proposal_id"),
    ...timestamps,
  },
  (t) => [
    // A slug is only meaningful within its category, and must be unique
    // there — two "kurtas" shelves under Apparel would make ?sub= ambiguous.
    uniqueIndex("subcategories_category_slug_idx").on(t.categoryId, t.slug),
    index("subcategories_category_idx").on(t.categoryId),
  ],
);

export const categoryProposals = pgTable(
  "category_proposals",
  {
    id: primaryId(),
    /** Who asked. */
    sellerId: uuid("seller_id")
      .notNull()
      .references(() => sellers.id, { onDelete: "cascade" }),

    kind: categoryProposalKindEnum("kind").notNull(),
    /** Parent category for a shelf proposal; null for a new top-level one. */
    parentCategoryId: uuid("parent_category_id").references(() => categories.id, {
      onDelete: "cascade",
    }),

    /** Exactly what the seller typed, kept verbatim for the admin to judge. */
    proposedLabel: text("proposed_label").notNull(),
    /** Optional "why this doesn't fit anywhere existing". */
    note: text("note"),

    status: categoryProposalStatusEnum("status").notNull().default("pending"),

    /** Admin decision trail. */
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    /** Shown to the seller when rejected — never a silent "no". */
    reviewNote: text("review_note"),

    /** What it became on approval (one or the other, by kind). */
    resultSubcategoryId: uuid("result_subcategory_id"),
    resultCategoryId: uuid("result_category_id"),

    ...timestamps,
  },
  (t) => [
    index("category_proposals_status_idx").on(t.status),
    index("category_proposals_seller_idx").on(t.sellerId),
  ],
);

export const subcategoriesRelations = relations(subcategories, ({ one }) => ({
  category: one(categories, {
    fields: [subcategories.categoryId],
    references: [categories.id],
  }),
}));

export const categoryProposalsRelations = relations(categoryProposals, ({ one }) => ({
  seller: one(sellers, {
    fields: [categoryProposals.sellerId],
    references: [sellers.id],
  }),
  parentCategory: one(categories, {
    fields: [categoryProposals.parentCategoryId],
    references: [categories.id],
  }),
  reviewedBy: one(users, {
    fields: [categoryProposals.reviewedByUserId],
    references: [users.id],
  }),
}));

// Named ...Row to stay distinct from the static-config `Subcategory` type in
// lib/categories/subcategories.ts — the registry merges both, so callers
// routinely see the two side by side.
export type SubcategoryRow = typeof subcategories.$inferSelect;
export type NewSubcategoryRow = typeof subcategories.$inferInsert;
export type CategoryProposal = typeof categoryProposals.$inferSelect;
export type NewCategoryProposal = typeof categoryProposals.$inferInsert;
