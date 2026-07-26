import "server-only";

/**
 * The live shelf taxonomy = curated static config + admin-approved rows.
 *
 * `lib/categories/subcategories.ts` stays the pure, client-safe base map. It
 * can't grow without a deploy, which is exactly the wall sellers kept hitting
 * ("Apparel exists, but there's no shelf for kurtas"). This module is the
 * server-side read that merges the approved `subcategories` rows on top, so
 * an admin approval puts a new shelf in buyer filters immediately.
 *
 * Precedence: a curated shelf always wins a slug collision. The static entries
 * carry Google Merchant metadata (googleCategory, requiresSize, gender) that a
 * seller-proposed row has no way to supply, and silently shadowing one would
 * break the feed.
 *
 * Client components take the merged list as a prop — they must not import
 * this (it's server-only, and the pure module is what they're for).
 */

import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { categories, subcategories } from "@/lib/db/schema";
import { type Subcategory, subcategoriesFor } from "./subcategories";

/** A shelf plus where it came from — the admin UI distinguishes the two. */
export type ResolvedSubcategory = Subcategory & {
  source: "curated" | "approved";
};

/**
 * Every shelf for one category: curated first (in config order), then
 * approved rows by position. Returns [] for an unknown/absent slug.
 */
export async function loadSubcategoriesFor(
  categorySlug: string | null | undefined,
): Promise<ResolvedSubcategory[]> {
  if (!categorySlug) return [];

  const curated: ResolvedSubcategory[] = subcategoriesFor(categorySlug).map((s) => ({
    ...s,
    source: "curated" as const,
  }));

  const rows = await db
    .select({
      slug: subcategories.slug,
      label: subcategories.label,
      position: subcategories.position,
    })
    .from(subcategories)
    .innerJoin(categories, eq(categories.id, subcategories.categoryId))
    .where(eq(categories.slug, categorySlug))
    .orderBy(asc(subcategories.position), asc(subcategories.label));

  const taken = new Set(curated.map((s) => s.slug));
  const approved: ResolvedSubcategory[] = rows
    .filter((r) => !taken.has(r.slug))
    .map((r) => ({ slug: r.slug, label: r.label, source: "approved" as const }));

  return [...curated, ...approved];
}

/** Same merge, for many categories at once (the seller editor + bulk help). */
export async function loadSubcategoryMap(
  categorySlugs: readonly string[],
): Promise<Record<string, ResolvedSubcategory[]>> {
  const out: Record<string, ResolvedSubcategory[]> = {};
  if (categorySlugs.length === 0) return out;

  // One query for every approved row, then bucket in memory — the table is
  // small (admin-curated) and this keeps it to a single round-trip.
  const rows = await db
    .select({
      categorySlug: categories.slug,
      slug: subcategories.slug,
      label: subcategories.label,
      position: subcategories.position,
    })
    .from(subcategories)
    .innerJoin(categories, eq(categories.id, subcategories.categoryId))
    .orderBy(asc(subcategories.position), asc(subcategories.label));

  const approvedBySlug = new Map<string, Array<{ slug: string; label: string }>>();
  for (const r of rows) {
    const list = approvedBySlug.get(r.categorySlug) ?? [];
    list.push({ slug: r.slug, label: r.label });
    approvedBySlug.set(r.categorySlug, list);
  }

  for (const categorySlug of categorySlugs) {
    const curated: ResolvedSubcategory[] = subcategoriesFor(categorySlug).map((s) => ({
      ...s,
      source: "curated" as const,
    }));
    const taken = new Set(curated.map((s) => s.slug));
    const approved: ResolvedSubcategory[] = (approvedBySlug.get(categorySlug) ?? [])
      .filter((r) => !taken.has(r.slug))
      .map((r) => ({ ...r, source: "approved" as const }));
    out[categorySlug] = [...curated, ...approved];
  }
  return out;
}

/** Look up one merged shelf; null when the pair doesn't exist. */
export async function findLiveSubcategory(
  categorySlug: string | null | undefined,
  subcategorySlug: string | null | undefined,
): Promise<ResolvedSubcategory | null> {
  if (!subcategorySlug) return null;
  const all = await loadSubcategoriesFor(categorySlug);
  return all.find((s) => s.slug === subcategorySlug) ?? null;
}
