/**
 * Pure helpers for parsing the listings-page URL state. Splitting them out
 * keeps tests off the DB stack and lets the page + the row-action server
 * actions share the same allow-list of values.
 */

export const LISTING_STATUSES = ["all", "draft", "review", "published", "archived"] as const;
export type ListingStatusFilter = (typeof LISTING_STATUSES)[number];

export const LISTING_SORTS = ["recent", "views", "orders"] as const;
export type ListingSort = (typeof LISTING_SORTS)[number];

export const PAGE_SIZE = 25;

export type ListingsQuery = {
  status: ListingStatusFilter;
  category: string | null;
  q: string;
  sort: ListingSort;
  page: number;
};

export function parseListingsQuery(
  raw: Record<string, string | string[] | undefined>,
): ListingsQuery {
  const first = (k: string): string | undefined => {
    const v = raw[k];
    if (Array.isArray(v)) return v[0];
    return v;
  };
  const statusRaw = first("status");
  const sortRaw = first("sort");
  const pageRaw = first("page");
  const category = first("category");
  const q = (first("q") ?? "").trim();

  return {
    status: (LISTING_STATUSES as readonly string[]).includes(statusRaw ?? "")
      ? (statusRaw as ListingStatusFilter)
      : "all",
    category: category && category.trim().length > 0 ? category.trim() : null,
    q,
    sort: (LISTING_SORTS as readonly string[]).includes(sortRaw ?? "")
      ? (sortRaw as ListingSort)
      : "recent",
    page: clampPage(pageRaw),
  };
}

function clampPage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "1", 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  if (n > 1000) return 1000;
  return n;
}

export function buildListingsHref(input: Partial<ListingsQuery>): string {
  const params = new URLSearchParams();
  if (input.status && input.status !== "all") params.set("status", input.status);
  if (input.category) params.set("category", input.category);
  if (input.q) params.set("q", input.q);
  if (input.sort && input.sort !== "recent") params.set("sort", input.sort);
  if (input.page && input.page > 1) params.set("page", String(input.page));
  const qs = params.toString();
  return qs ? `/seller/listings?${qs}` : "/seller/listings";
}
