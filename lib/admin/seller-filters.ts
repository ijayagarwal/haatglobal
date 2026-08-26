/**
 * Filter state for /admin/sellers.
 *
 * Pure — no DB imports — so the parsing and the href-building are unit
 * testable without standing up Drizzle.
 *
 * The filters are three independent questions rather than one list of
 * mutually exclusive chips, because an admin working the review queue
 * genuinely needs to ask two at once: "pending review AND no bank account on
 * file" is the queue worth working, and a single-select filter cannot say it.
 */

export const SELLER_STATUSES = ["all", "pending", "approved", "suspended"] as const;
export type SellerStatusFilter = (typeof SELLER_STATUSES)[number];

export const SELLER_TIERS = ["any", "new", "verified", "trade"] as const;
export type SellerTierFilter = (typeof SELLER_TIERS)[number];

export const SELLER_FLAGS = [
  "any",
  "note_open",
  "no_bank",
  "no_gst_iec",
  "incomplete",
  "overridden",
  "story_live",
] as const;
export type SellerFlagFilter = (typeof SELLER_FLAGS)[number];

export const SELLER_SORTS = ["newest", "oldest", "orders"] as const;
export type SellerSortFilter = (typeof SELLER_SORTS)[number];

export type SellerFilters = {
  status: SellerStatusFilter;
  tier: SellerTierFilter;
  flag: SellerFlagFilter;
  sort: SellerSortFilter;
};

export const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending review" },
  { value: "approved", label: "Approved" },
  { value: "suspended", label: "Suspended" },
] as const;

export const TIER_OPTIONS = [
  { value: "any", label: "Any tier" },
  { value: "new", label: "New" },
  { value: "verified", label: "haat verified" },
  { value: "trade", label: "Trade" },
] as const;

export const FLAG_OPTIONS = [
  { value: "any", label: "No filter" },
  { value: "note_open", label: "Note showing" },
  { value: "no_bank", label: "No bank account" },
  { value: "no_gst_iec", label: "No GST or IEC" },
  { value: "incomplete", label: "Signup unfinished" },
  { value: "overridden", label: "Tier pinned" },
  { value: "story_live", label: "Story published" },
] as const;

export const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "orders", label: "Most orders" },
] as const;

function pick<T extends string>(
  value: string | string[] | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/**
 * Read filters off the URL. Anything unrecognised falls back to the neutral
 * value rather than erroring — a hand-edited or stale query string should
 * show the unfiltered list, never a crash.
 */
export function parseSellerFilters(
  raw: Record<string, string | string[] | undefined>,
): SellerFilters {
  return {
    status: pick(raw.status, SELLER_STATUSES, "all"),
    tier: pick(raw.tier, SELLER_TIERS, "any"),
    flag: pick(raw.flag, SELLER_FLAGS, "any"),
    sort: pick(raw.sort, SELLER_SORTS, "newest"),
  };
}

/** True when nothing is narrowing the list. */
export function isDefaultFilters(f: SellerFilters): boolean {
  return f.status === "all" && f.tier === "any" && f.flag === "any" && f.sort === "newest";
}

const NEUTRAL: SellerFilters = { status: "all", tier: "any", flag: "any", sort: "newest" };

/**
 * URL for the current filter state with one dimension changed.
 *
 * Clicking the already-active chip clears that dimension back to neutral, so
 * a filter is its own off-switch and nobody has to hunt for a reset button.
 * Neutral values are omitted from the query string entirely — a filtered URL
 * an admin pastes into Slack should say what it filters and nothing else.
 */
export function buildSellerFilterHref<K extends keyof SellerFilters>(
  current: SellerFilters,
  q: string,
  key: K,
  value: SellerFilters[K],
): string {
  const next: SellerFilters = { ...current, [key]: value };
  if (current[key] === value) next[key] = NEUTRAL[key];

  const params = new URLSearchParams();
  if (q) params.set("q", q);
  for (const k of ["status", "tier", "flag", "sort"] as const) {
    if (next[k] !== NEUTRAL[k]) params.set(k, next[k]);
  }
  const qs = params.toString();
  return qs ? `/admin/sellers?${qs}` : "/admin/sellers";
}
