/**
 * Live categories — what haat sells today.
 *
 * We're starting small: fabric, clothing, jewellery, and bags. Every other
 * category in the taxonomy stays hidden from browse and instead collects
 * demand through /requests (the category-vote hub), so we expand based on
 * what buyers actually ask for. Add a slug here to make that category
 * browsable across the storefront + listable by sellers.
 *
 * Pure config (no DB) so it's importable anywhere — browse surfaces, the
 * seller listing picker, the sitemap, and the /requests hub all agree.
 */

export const LIVE_CATEGORY_SLUGS = [
  "handwoven-textiles",
  "apparel",
  "jewellery",
  "leather-bags",
  "art-craft",
] as const;

const LIVE_SET = new Set<string>(LIVE_CATEGORY_SLUGS);

export function isLiveCategory(slug: string | null | undefined): boolean {
  return !!slug && LIVE_SET.has(slug);
}

/** Filter any list of category-like rows down to the live ones. */
export function onlyLiveCategories<T extends { slug: string }>(rows: T[]): T[] {
  return rows.filter((r) => LIVE_SET.has(r.slug));
}
