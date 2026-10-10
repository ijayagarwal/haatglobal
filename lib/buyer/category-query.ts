/**
 * Pure helpers for parsing the category-page URL state.
 *
 * Kept off the DB stack so unit tests don't transitively import the env
 * validator or the Drizzle client. The filters themselves are the shared
 * browse vocabulary (lib/buyer/browse-query.ts) — the same on /search — and
 * this module adds what's category-specific: the shelf (`sub`), the sort,
 * and the page.
 *
 * Sort:
 *   • `recent` (default — newest first)
 *   • `popular` (most ordered, then most viewed)
 *   • `price-asc` / `price-desc`
 *   • `ers` — "Recommended": best-prepared listings first (Export Readiness)
 *
 * Pagination: 24 per page (spec §B-03). `page=2` for page 2.
 */

import {
  type BrowseFilters,
  clampPage,
  EMPTY_FILTERS,
  firstParam,
  parseBrowseFilters,
  writeBrowseParams,
} from "./browse-query";

export {
  ORDER_MODES,
  type OrderMode,
  PAGE_SIZE,
  SELLER_TIERS,
  type SellerTier,
  SHIP_TO_COUNTRIES,
  type ShipToCountry,
} from "./browse-query";

export const CATEGORY_SORTS = ["recent", "popular", "price-asc", "price-desc", "ers"] as const;
export type CategorySort = (typeof CATEGORY_SORTS)[number];

export type CategoryQuery = BrowseFilters & {
  /** Subcategory shelf slug (validated against the category by the page). */
  sub: string | null;
  sort: CategorySort;
  page: number;
};

const EMPTY_QUERY: CategoryQuery = { ...EMPTY_FILTERS, sub: null, sort: "recent", page: 1 };

export function parseCategoryQuery(
  raw: Record<string, string | string[] | undefined>,
): CategoryQuery {
  const sortRaw = firstParam(raw, "sort");
  const sort: CategorySort = (CATEGORY_SORTS as readonly string[]).includes(sortRaw ?? "")
    ? (sortRaw as CategorySort)
    : "recent";

  // Shelf slug — free-form here (lowercase slug shape only); the page
  // validates it against the category's actual shelves.
  const subRaw = firstParam(raw, "sub")?.trim().toLowerCase() ?? "";
  const sub = /^[a-z0-9-]{2,64}$/.test(subRaw) ? subRaw : null;

  return {
    ...parseBrowseFilters(raw),
    sub,
    sort,
    page: clampPage(firstParam(raw, "page")),
  };
}

export function buildCategoryHref(slug: string, input: Partial<CategoryQuery>): string {
  const q: CategoryQuery = { ...EMPTY_QUERY, ...input };
  const params = new URLSearchParams();
  if (q.sub) params.set("sub", q.sub);
  writeBrowseParams(params, q);
  if (q.sort !== "recent") params.set("sort", q.sort);
  if (q.page > 1) params.set("page", String(q.page));
  const qs = params.toString();
  return qs ? `/c/${slug}?${qs}` : `/c/${slug}`;
}
