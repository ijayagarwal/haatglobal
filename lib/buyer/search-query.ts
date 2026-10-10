/**
 * Pure helpers for parsing the /search URL state.
 *
 * The filters are the shared browse vocabulary (lib/buyer/browse-query.ts),
 * identical to the category page, so a buyer moving between the two keeps
 * one mental model. Search adds:
 *   • `q` — the query text. Trimmed, max-length-capped.
 *   • `sort=relevance` — the default when q is set ("Best match").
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

export const SEARCH_SORTS = [
  "relevance",
  "recent",
  "popular",
  "price-asc",
  "price-desc",
  "ers",
] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

export const QUERY_MAX_CHARS = 200;

export type SearchQuery = BrowseFilters & {
  q: string;
  sort: SearchSort;
  page: number;
};

const EMPTY: SearchQuery = { ...EMPTY_FILTERS, q: "", sort: "relevance", page: 1 };

export function parseSearchQuery(raw: Record<string, string | string[] | undefined>): SearchQuery {
  const q = (firstParam(raw, "q") ?? "").trim().slice(0, QUERY_MAX_CHARS);

  const sortRaw = firstParam(raw, "sort");
  const sort: SearchSort = (SEARCH_SORTS as readonly string[]).includes(sortRaw ?? "")
    ? (sortRaw as SearchSort)
    : q
      ? "relevance"
      : "recent";

  return {
    ...parseBrowseFilters(raw),
    q,
    sort,
    page: clampPage(firstParam(raw, "page")),
  };
}

export function buildSearchHref(input: Partial<SearchQuery>): string {
  const q: SearchQuery = { ...EMPTY, ...input };
  // Re-derive the default sort so callers don't have to remember the rule.
  if (input.sort === undefined) {
    q.sort = q.q ? "relevance" : "recent";
  }
  const params = new URLSearchParams();
  if (q.q) params.set("q", q.q);
  writeBrowseParams(params, q);
  if (q.sort && q.sort !== (q.q ? "relevance" : "recent")) params.set("sort", q.sort);
  if (q.page > 1) params.set("page", String(q.page));
  const qs = params.toString();
  return qs ? `/search?${qs}` : "/search";
}
