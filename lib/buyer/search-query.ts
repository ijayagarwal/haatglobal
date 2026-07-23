/**
 * Pure helpers for parsing the /search URL state.
 *
 * Mirrors lib/buyer/category-query.ts in shape — same allow-lists for
 * tier + ship-to + price band so a buyer who switches from a category
 * page to a search page (or vice versa) carries an intuitive filter
 * vocabulary.
 *
 * The two differences:
 *   • `q` — the query text. Trimmed, max-length-capped.
 *   • `sort` — adds `relevance` (default when q is set) and drops the
 *     category-style sort defaults. `most-loved` is reserved but not
 *     wired at MVP (needs review counts; lands in P5).
 */

export const SEARCH_SORTS = ["relevance", "recent", "price-asc", "price-desc", "ers"] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

export const SELLER_TIERS = ["new", "verified", "trade"] as const;
export type SellerTier = (typeof SELLER_TIERS)[number];

export const SHIP_TO_COUNTRIES = ["US", "GB", "AE", "CA", "AU", "SG", "DE", "FR"] as const;
export type ShipToCountry = (typeof SHIP_TO_COUNTRIES)[number];

// Mirrors lib/buyer/category-query.ts. `bulk` = listings that take a
// wholesale quote (rfqEnabled); `simple` = listings a buyer can order as a
// single unit (not bulkOnly); null = everything.
export const ORDER_MODES = ["bulk", "simple"] as const;
export type OrderMode = (typeof ORDER_MODES)[number];

export const PAGE_SIZE = 24;
export const QUERY_MAX_CHARS = 200;

export type SearchQuery = {
  q: string;
  giOnly: boolean;
  priceMinInr: number | null;
  priceMaxInr: number | null;
  tiers: SellerTier[];
  shipTo: ShipToCountry | null;
  orderMode: OrderMode | null;
  sort: SearchSort;
  page: number;
};

const EMPTY: SearchQuery = {
  q: "",
  giOnly: false,
  priceMinInr: null,
  priceMaxInr: null,
  tiers: [],
  shipTo: null,
  orderMode: null,
  sort: "relevance",
  page: 1,
};

export function parseSearchQuery(raw: Record<string, string | string[] | undefined>): SearchQuery {
  const first = (k: string): string | undefined => {
    const v = raw[k];
    if (Array.isArray(v)) return v[0];
    return v;
  };
  const q = (first("q") ?? "").trim().slice(0, QUERY_MAX_CHARS);

  const sortRaw = first("sort");
  const sort: SearchSort = (SEARCH_SORTS as readonly string[]).includes(sortRaw ?? "")
    ? (sortRaw as SearchSort)
    : q
      ? "relevance"
      : "recent";

  const tiersRawRaw = raw.tier;
  const tiersRaw: string[] = Array.isArray(tiersRawRaw)
    ? tiersRawRaw
    : tiersRawRaw
      ? [tiersRawRaw]
      : [];
  const tierSet = new Set<SellerTier>();
  for (const segment of tiersRaw) {
    for (const part of segment.split(",")) {
      const trimmed = part.trim();
      if ((SELLER_TIERS as readonly string[]).includes(trimmed)) {
        tierSet.add(trimmed as SellerTier);
      }
    }
  }

  const shipToRaw = first("shipTo");
  const shipTo: ShipToCountry | null = (SHIP_TO_COUNTRIES as readonly string[]).includes(
    shipToRaw ?? "",
  )
    ? (shipToRaw as ShipToCountry)
    : null;

  const orderRaw = first("order");
  const orderMode: OrderMode | null = (ORDER_MODES as readonly string[]).includes(orderRaw ?? "")
    ? (orderRaw as OrderMode)
    : null;

  return {
    q,
    giOnly: first("gi") === "1",
    priceMinInr: clampPrice(first("pmin")),
    priceMaxInr: clampPrice(first("pmax")),
    tiers: Array.from(tierSet),
    shipTo,
    orderMode,
    sort,
    page: clampPage(first("page")),
  };
}

function clampPrice(raw: string | undefined): number | null {
  if (raw === undefined || raw === "") return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n > 100_000_000) return 100_000_000;
  return n;
}

function clampPage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "1", 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  if (n > 1000) return 1000;
  return n;
}

export function buildSearchHref(input: Partial<SearchQuery>): string {
  const q: SearchQuery = { ...EMPTY, ...input };
  // Re-derive the default sort so callers don't have to remember the rule.
  if (input.sort === undefined) {
    q.sort = q.q ? "relevance" : "recent";
  }
  const params = new URLSearchParams();
  if (q.q) params.set("q", q.q);
  if (q.giOnly) params.set("gi", "1");
  if (q.priceMinInr !== null) params.set("pmin", String(q.priceMinInr));
  if (q.priceMaxInr !== null) params.set("pmax", String(q.priceMaxInr));
  if (q.tiers.length > 0) params.set("tier", q.tiers.join(","));
  if (q.shipTo) params.set("shipTo", q.shipTo);
  if (q.orderMode) params.set("order", q.orderMode);
  if (q.sort && q.sort !== (q.q ? "relevance" : "recent")) params.set("sort", q.sort);
  if (q.page > 1) params.set("page", String(q.page));
  const qs = params.toString();
  return qs ? `/search?${qs}` : "/search";
}
