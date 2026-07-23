/**
 * Pure helpers for parsing the category-page URL state.
 *
 * Mirrors lib/seller/listings-query.ts: kept off the DB stack so unit tests
 * don't transitively import the env validator or the Drizzle client. The
 * page (`app/(storefront)/c/[slug]/page.tsx`) and the filter sidebar
 * (`components/buyer/category/CategoryFilters.tsx`) share the same
 * allow-lists.
 *
 * Filter dimensions exposed at MVP:
 *   • GI Tag toggle (`gi=1`)
 *   • Price range, in **rupees** (`pmin`, `pmax` — caller converts to paise)
 *   • Seller tier (`tier=verified,trade` — comma list, allow-listed)
 *   • Ship-to country (`shipTo=US` — ISO-3166 alpha-2, allow-listed)
 *
 * Sort:
 *   • `recent` (default — publishedAt desc)
 *   • `price-asc` / `price-desc`
 *   • `ers` (best Export Readiness Score first)
 *
 * Pagination: 24 per page (spec §B-03 "24 + Load more"). `page=2` for page 2.
 */

export const CATEGORY_SORTS = ["recent", "price-asc", "price-desc", "ers"] as const;
export type CategorySort = (typeof CATEGORY_SORTS)[number];

export const SELLER_TIERS = ["new", "verified", "trade"] as const;
export type SellerTier = (typeof SELLER_TIERS)[number];

export const SHIP_TO_COUNTRIES = ["US", "GB", "AE", "CA", "AU", "SG", "DE", "FR"] as const;
export type ShipToCountry = (typeof SHIP_TO_COUNTRIES)[number];

// How the buyer wants to order. Some sellers list wholesale-only (bulkOnly);
// some buyers only want retail. `bulk` = listings that take a bulk quote
// (rfqEnabled); `simple` = listings you can buy as a single order (not
// bulkOnly). null = show everything.
export const ORDER_MODES = ["bulk", "simple"] as const;
export type OrderMode = (typeof ORDER_MODES)[number];

export const PAGE_SIZE = 24;

export type CategoryQuery = {
  giOnly: boolean;
  priceMinInr: number | null;
  priceMaxInr: number | null;
  tiers: SellerTier[];
  shipTo: ShipToCountry | null;
  /** Subcategory shelf slug (validated against the category by the page). */
  sub: string | null;
  /** Bulk vs single-order filter (`order=bulk|simple`). */
  orderMode: OrderMode | null;
  sort: CategorySort;
  page: number;
};

const EMPTY_QUERY: CategoryQuery = {
  giOnly: false,
  priceMinInr: null,
  priceMaxInr: null,
  tiers: [],
  shipTo: null,
  sub: null,
  orderMode: null,
  sort: "recent",
  page: 1,
};

export function parseCategoryQuery(
  raw: Record<string, string | string[] | undefined>,
): CategoryQuery {
  const first = (k: string): string | undefined => {
    const v = raw[k];
    if (Array.isArray(v)) return v[0];
    return v;
  };

  const sortRaw = first("sort");
  const sort: CategorySort = (CATEGORY_SORTS as readonly string[]).includes(sortRaw ?? "")
    ? (sortRaw as CategorySort)
    : "recent";

  // `tier` arrives either as a comma list (`tier=verified,trade`) — what
  // `buildCategoryHref` emits — or as repeated keys (`tier=verified&tier=trade`)
  // — what the filter sidebar's multi-checkbox form sends. Accept both,
  // dedupe, and allow-list against SELLER_TIERS.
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
  const tiers: SellerTier[] = Array.from(tierSet);

  const shipToRaw = first("shipTo");
  const shipTo: ShipToCountry | null = (SHIP_TO_COUNTRIES as readonly string[]).includes(
    shipToRaw ?? "",
  )
    ? (shipToRaw as ShipToCountry)
    : null;

  // Shelf slug — free-form here (lowercase slug shape only); the page
  // validates it against the category's actual shelves.
  const subRaw = first("sub")?.trim().toLowerCase() ?? "";
  const sub = /^[a-z0-9-]{2,64}$/.test(subRaw) ? subRaw : null;

  const orderRaw = first("order");
  const orderMode: OrderMode | null = (ORDER_MODES as readonly string[]).includes(orderRaw ?? "")
    ? (orderRaw as OrderMode)
    : null;

  return {
    giOnly: first("gi") === "1",
    priceMinInr: clampPrice(first("pmin")),
    priceMaxInr: clampPrice(first("pmax")),
    tiers,
    shipTo,
    sub,
    orderMode,
    sort,
    page: clampPage(first("page")),
  };
}

function clampPrice(raw: string | undefined): number | null {
  if (raw === undefined || raw === "") return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n > 100_000_000) return 100_000_000; // ₹10 cr ceiling — sanity clamp
  return n;
}

function clampPage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "1", 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  if (n > 1000) return 1000;
  return n;
}

export function buildCategoryHref(slug: string, input: Partial<CategoryQuery>): string {
  const q: CategoryQuery = { ...EMPTY_QUERY, ...input };
  const params = new URLSearchParams();
  if (q.giOnly) params.set("gi", "1");
  if (q.priceMinInr !== null) params.set("pmin", String(q.priceMinInr));
  if (q.priceMaxInr !== null) params.set("pmax", String(q.priceMaxInr));
  if (q.tiers.length > 0) params.set("tier", q.tiers.join(","));
  if (q.shipTo) params.set("shipTo", q.shipTo);
  if (q.sub) params.set("sub", q.sub);
  if (q.orderMode) params.set("order", q.orderMode);
  if (q.sort !== "recent") params.set("sort", q.sort);
  if (q.page > 1) params.set("page", String(q.page));
  const qs = params.toString();
  return qs ? `/c/${slug}?${qs}` : `/c/${slug}`;
}
