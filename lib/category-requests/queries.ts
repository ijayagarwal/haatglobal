import "server-only";

/**
 * Reads for the category demand system — the /requests hub and the admin
 * demand dashboard.
 */

import { and, asc, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { isLiveCategory } from "@/lib/categories/live";
import { db } from "@/lib/db/client";
import { categories, categoryRequests } from "@/lib/db/schema";
import { resolveVoterKey } from "./voter";

export type RequestableCategory = {
  slug: string;
  nameEn: string;
  descriptionEn: string | null;
  /** DB hero override — resolve via categoryHero(slug, heroImage) for display. */
  heroImage: string | null;
  votes: number;
  /** Whether the current voter has already upvoted this one. */
  voted: boolean;
};

/** Active-but-not-live categories, with vote counts + the current voter's picks. */
export async function loadRequestableCategories(): Promise<RequestableCategory[]> {
  const cats = await db
    .select({
      slug: categories.slug,
      nameEn: categories.nameEn,
      descriptionEn: categories.descriptionEn,
      heroImage: categories.heroImage,
    })
    .from(categories)
    .where(eq(categories.active, true))
    .orderBy(asc(categories.position));
  const requestable = cats.filter((c) => !isLiveCategory(c.slug));

  const counts = await db
    .select({ slug: categoryRequests.categorySlug, n: count() })
    .from(categoryRequests)
    .where(isNotNull(categoryRequests.categorySlug))
    .groupBy(categoryRequests.categorySlug);
  const countBySlug = new Map(counts.map((c) => [c.slug, Number(c.n)]));

  const voterKey = await resolveVoterKey();
  const mine = voterKey
    ? await db
        .select({ slug: categoryRequests.categorySlug })
        .from(categoryRequests)
        .where(
          and(eq(categoryRequests.voterKey, voterKey), isNotNull(categoryRequests.categorySlug)),
        )
    : [];
  const votedSet = new Set(mine.map((m) => m.slug));

  return requestable
    .map((c) => ({
      slug: c.slug,
      nameEn: c.nameEn,
      descriptionEn: c.descriptionEn,
      heroImage: c.heroImage,
      votes: countBySlug.get(c.slug) ?? 0,
      voted: votedSet.has(c.slug),
    }))
    .sort((a, b) => b.votes - a.votes || a.nameEn.localeCompare(b.nameEn));
}

export type CategoryTally = { slug: string; nameEn: string; votes: number };
export type CategorySuggestion = { id: string; note: string; createdAt: Date };

export type CategoryRequestSummary = {
  tallies: CategoryTally[];
  suggestions: CategorySuggestion[];
  totalVotes: number;
  totalSuggestions: number;
};

/** Admin view: per-category tallies + the free-text suggestions. */
export async function loadCategoryRequestSummary(): Promise<CategoryRequestSummary> {
  const [counts, cats, suggestionRows] = await Promise.all([
    db
      .select({ slug: categoryRequests.categorySlug, n: count() })
      .from(categoryRequests)
      .where(isNotNull(categoryRequests.categorySlug))
      .groupBy(categoryRequests.categorySlug),
    db.select({ slug: categories.slug, nameEn: categories.nameEn }).from(categories),
    db
      .select({
        id: categoryRequests.id,
        note: categoryRequests.note,
        createdAt: categoryRequests.createdAt,
      })
      .from(categoryRequests)
      .where(and(isNull(categoryRequests.categorySlug), isNotNull(categoryRequests.note)))
      .orderBy(desc(categoryRequests.createdAt))
      .limit(500),
  ]);

  const nameBySlug = new Map(cats.map((c) => [c.slug, c.nameEn]));
  const tallies: CategoryTally[] = counts
    .map((c) => ({
      slug: c.slug ?? "",
      nameEn: (c.slug && nameBySlug.get(c.slug)) || c.slug || "Unknown",
      votes: Number(c.n),
    }))
    .sort((a, b) => b.votes - a.votes);

  const suggestions: CategorySuggestion[] = suggestionRows.map((s) => ({
    id: s.id,
    note: s.note ?? "",
    createdAt: s.createdAt,
  }));

  return {
    tallies,
    suggestions,
    totalVotes: tallies.reduce((n, t) => n + t.votes, 0),
    totalSuggestions: suggestions.length,
  };
}
