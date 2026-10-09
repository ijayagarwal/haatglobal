/**
 * Buyer browse filters — ONE vocabulary for the category page (/c/[slug])
 * and search (/search). Pure: no DB, no server-only imports, so the parser
 * is unit-tested and the filter UI can import the allow-lists.
 *
 * Everything lives in the URL (shareable, back-button safe, cacheable):
 *
 *   order=simple|bulk|wholesale   How the buyer wants to buy:
 *                                   simple    → can be bought as a single piece
 *                                   bulk      → seller takes bulk quotes (RFQ)
 *                                   wholesale → seller sells in bulk ONLY
 *   moq=10|25|50|100|250          With bulk/wholesale: the seller's minimum
 *                                 order is at most this many units
 *   avail=ready|made-to-order     Ready to ship (in stock) vs crafted on order
 *   from=<state-slug>             Made in — the maker's state (lib/geo/india-states)
 *   pmin, pmax, pcur              Price band, in `pcur` major units (the buyer's
 *                                 display currency). No pcur = rupees, which is
 *                                 what links shared before pcur existed meant.
 *   gi=1                          GI Tag certified only
 *   tier=verified,trade           Seller tier (comma list or repeated keys)
 *   shipTo=US                     Ships to (kept for old links; a listing with
 *                                 no ship-to list ships everywhere haat serves)
 */

import { indianStateBySlug } from "@/lib/geo/india-states";

export const SELLER_TIERS = ["new", "verified", "trade"] as const;
export type SellerTier = (typeof SELLER_TIERS)[number];

export const SHIP_TO_COUNTRIES = ["US", "GB", "AE", "CA", "AU", "SG", "DE", "FR"] as const;
export type ShipToCountry = (typeof SHIP_TO_COUNTRIES)[number];

export const ORDER_MODES = ["simple", "bulk", "wholesale"] as const;
export type OrderMode = (typeof ORDER_MODES)[number];

export const MOQ_CAPS = [10, 25, 50, 100, 250] as const;

export const AVAILABILITY = ["ready", "made-to-order"] as const;
export type Availability = (typeof AVAILABILITY)[number];

/** Currencies a price band can be expressed in (lib/fx/types SUPPORTED_CURRENCIES). */
export const PRICE_CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "CAD", "AUD", "SGD"] as const;
export type PriceCurrency = (typeof PRICE_CURRENCIES)[number];

export const PAGE_SIZE = 24;
const PRICE_CEILING = 100_000_000;

export type BrowseFilters = {
  giOnly: boolean;
  /** Major units of `priceCurrency`. */
  priceMin: number | null;
  priceMax: number | null;
  priceCurrency: PriceCurrency;
  tiers: SellerTier[];
  shipTo: ShipToCountry | null;
  orderMode: OrderMode | null;
  /** Max acceptable seller minimum order (units); only with bulk/wholesale. */
  moqMax: number | null;
  availability: Availability | null;
  /** Maker's state slug (lib/geo/india-states). */
  origin: string | null;
};

export const EMPTY_FILTERS: BrowseFilters = {
  giOnly: false,
  priceMin: null,
  priceMax: null,
  priceCurrency: "INR",
  tiers: [],
  shipTo: null,
  orderMode: null,
  moqMax: null,
  availability: null,
  origin: null,
};

type RawParams = Record<string, string | string[] | undefined>;

export function firstParam(raw: RawParams, k: string): string | undefined {
  const v = raw[k];
  return Array.isArray(v) ? v[0] : v;
}

function oneOf<T extends string>(list: readonly T[], v: string | undefined): T | null {
  return v !== undefined && (list as readonly string[]).includes(v) ? (v as T) : null;
}

export function parseBrowseFilters(raw: RawParams): BrowseFilters {
  // `tier` arrives as a comma list (`tier=verified,trade`, what links emit)
  // or as repeated keys (`tier=verified&tier=trade`, what the checkbox form
  // sends). Accept both, dedupe, allow-list.
  const tierRaw = raw.tier;
  const tierParts = (Array.isArray(tierRaw) ? tierRaw : tierRaw ? [tierRaw] : []).flatMap((s) =>
    s.split(","),
  );
  const tiers = Array.from(
    new Set(tierParts.map((t) => oneOf(SELLER_TIERS, t.trim())).filter((t) => t !== null)),
  );

  // A minimum-order cap only means something for bulk buying, so setting
  // one with no order type picked implies bulk quotes; with single pieces
  // it's ignored.
  const moqRaw = Number.parseInt(firstParam(raw, "moq") ?? "", 10);
  const moqValid = (MOQ_CAPS as readonly number[]).includes(moqRaw);
  const orderMode =
    oneOf(ORDER_MODES, firstParam(raw, "order")) ?? (moqValid ? ("bulk" as const) : null);
  const moqMax = moqValid && orderMode !== "simple" ? moqRaw : null;

  const originRaw = firstParam(raw, "from")?.trim().toLowerCase();
  const origin = indianStateBySlug(originRaw)?.slug ?? null;

  let priceMin = clampPrice(firstParam(raw, "pmin"));
  let priceMax = clampPrice(firstParam(raw, "pmax"));
  // A reversed band is a typo, not a request for nothing.
  if (priceMin !== null && priceMax !== null && priceMin > priceMax) {
    [priceMin, priceMax] = [priceMax, priceMin];
  }

  return {
    giOnly: firstParam(raw, "gi") === "1",
    priceMin,
    priceMax,
    priceCurrency: oneOf(PRICE_CURRENCIES, firstParam(raw, "pcur")?.toUpperCase()) ?? "INR",
    tiers,
    shipTo: oneOf(SHIP_TO_COUNTRIES, firstParam(raw, "shipTo")),
    orderMode,
    moqMax,
    availability: oneOf(AVAILABILITY, firstParam(raw, "avail")),
    origin,
  };
}

/** Append the non-default filters to `params` (stable key order). */
export function writeBrowseParams(params: URLSearchParams, f: BrowseFilters): void {
  if (f.orderMode) params.set("order", f.orderMode);
  if (f.moqMax !== null && f.orderMode && f.orderMode !== "simple") {
    params.set("moq", String(f.moqMax));
  }
  if (f.availability) params.set("avail", f.availability);
  if (f.origin) params.set("from", f.origin);
  if (f.priceMin !== null) params.set("pmin", String(f.priceMin));
  if (f.priceMax !== null) params.set("pmax", String(f.priceMax));
  if ((f.priceMin !== null || f.priceMax !== null) && f.priceCurrency !== "INR") {
    params.set("pcur", f.priceCurrency);
  }
  if (f.giOnly) params.set("gi", "1");
  if (f.tiers.length > 0) params.set("tier", f.tiers.join(","));
  if (f.shipTo) params.set("shipTo", f.shipTo);
}

/** How many filters are narrowing the results (sort and page aren't filters). */
export function countActiveFilters(f: BrowseFilters): number {
  return (
    Number(f.giOnly) +
    Number(f.priceMin !== null || f.priceMax !== null) +
    Number(f.tiers.length > 0) +
    Number(f.shipTo !== null) +
    Number(f.orderMode !== null) +
    Number(f.moqMax !== null) +
    Number(f.availability !== null) +
    Number(f.origin !== null)
  );
}

export function clampPrice(raw: string | undefined): number | null {
  if (raw === undefined || raw === "") return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(n, PRICE_CEILING);
}

export function clampPage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "1", 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, 1000);
}

/**
 * Quick price bands in the buyer's currency — round numbers a person would
 * say out loud, not converted rupee figures. Each band is [min, max] in
 * major units; null = open-ended.
 */
const BAND_STEPS: Record<PriceCurrency, readonly number[]> = {
  INR: [1000, 2500, 5000, 10000, 25000],
  USD: [25, 50, 100, 250, 500],
  EUR: [25, 50, 100, 250, 500],
  GBP: [25, 50, 100, 250, 500],
  CAD: [25, 50, 100, 250, 500],
  AUD: [25, 50, 100, 250, 500],
  SGD: [25, 50, 100, 250, 500],
  AED: [100, 200, 500, 1000, 2000],
};

export function priceBands(currency: PriceCurrency): Array<[number | null, number | null]> {
  const steps = BAND_STEPS[currency];
  const bands: Array<[number | null, number | null]> = [[null, steps[0]]];
  for (let i = 0; i < steps.length - 1; i++) bands.push([steps[i], steps[i + 1]]);
  bands.push([steps[steps.length - 1], null]);
  return bands;
}

/** Filters minus one facet — what a chip's "remove" link points at. */
export function withoutFilter(f: BrowseFilters, facet: BrowseFacet): BrowseFilters {
  switch (facet) {
    case "order":
      return { ...f, orderMode: null, moqMax: null };
    case "moq":
      return { ...f, moqMax: null };
    case "avail":
      return { ...f, availability: null };
    case "from":
      return { ...f, origin: null };
    case "price":
      return { ...f, priceMin: null, priceMax: null, priceCurrency: "INR" };
    case "gi":
      return { ...f, giOnly: false };
    case "tier":
      return { ...f, tiers: [] };
    case "shipTo":
      return { ...f, shipTo: null };
  }
}

export type BrowseFacet = "order" | "moq" | "avail" | "from" | "price" | "gi" | "tier" | "shipTo";
