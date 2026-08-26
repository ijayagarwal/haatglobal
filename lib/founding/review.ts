/**
 * The First Hundred — admin review filters and label maps.
 *
 * Pure, so parsing and href-building are unit testable without the DB. Same
 * shape as lib/admin/seller-filters.ts on purpose: the two review queues
 * should feel like the same tool.
 */

export const APPLICATION_STATUSES = [
  "new",
  "reviewing",
  "shortlisted",
  "selected",
  "waitlisted",
  "declined",
  "withdrawn",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const STATUS_FILTERS = ["all", ...APPLICATION_STATUSES] as const;
export type ApplicationStatusFilter = (typeof STATUS_FILTERS)[number];

export const KIND_FILTERS = [
  "any",
  "artisan",
  "family_workshop",
  "cooperative",
  "d2c_brand",
  "exporter",
] as const;
export type ApplicantKindFilter = (typeof KIND_FILTERS)[number];

/**
 * Readiness cuts. These are the questions asked when narrowing a few thousand
 * applications to a hundred — "who could start next month" is a different
 * list from "who is most interesting", and both need to be reachable.
 */
export const READY_FILTERS = [
  "any",
  "sample_ready",
  "has_docs",
  "no_docs",
  "exports_already",
] as const;
export type ReadyFilter = (typeof READY_FILTERS)[number];

export const APPLICATION_SORTS = ["oldest", "newest", "score"] as const;
export type ApplicationSort = (typeof APPLICATION_SORTS)[number];

export type ApplicationFilters = {
  status: ApplicationStatusFilter;
  kind: ApplicantKindFilter;
  ready: ReadyFilter;
  sort: ApplicationSort;
};

const NEUTRAL: ApplicationFilters = {
  status: "all",
  kind: "any",
  ready: "any",
  sort: "oldest",
};

export const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  { value: "new", label: "Unread" },
  { value: "reviewing", label: "Reviewing" },
  { value: "shortlisted", label: "Shortlisted" },
  { value: "selected", label: "Selected" },
  { value: "waitlisted", label: "Waitlisted" },
  { value: "declined", label: "Declined" },
] as const;

export const KIND_OPTIONS = [
  { value: "any", label: "Any kind" },
  { value: "artisan", label: "Artisan" },
  { value: "family_workshop", label: "Family workshop" },
  { value: "cooperative", label: "Cooperative" },
  { value: "d2c_brand", label: "D2C brand" },
  { value: "exporter", label: "Exporter" },
] as const;

export const READY_OPTIONS = [
  { value: "any", label: "No filter" },
  { value: "sample_ready", label: "Can post a sample" },
  { value: "has_docs", label: "Has GST or IEC" },
  { value: "no_docs", label: "Needs GST and IEC" },
  { value: "exports_already", label: "Exports already" },
] as const;

export const SORT_OPTIONS = [
  { value: "oldest", label: "Longest waiting" },
  { value: "newest", label: "Newest" },
  { value: "score", label: "Highest scored" },
] as const;

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  new: "Unread",
  reviewing: "Reviewing",
  shortlisted: "Shortlisted",
  selected: "Selected",
  waitlisted: "Waitlisted",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

export const KIND_LABELS: Record<string, string> = {
  artisan: "Individual artisan",
  family_workshop: "Family workshop",
  cooperative: "Cooperative",
  d2c_brand: "D2C brand",
  exporter: "Exporter",
};

export const PRODUCTION_LABELS: Record<string, string> = {
  under_50: "Under 50/mo",
  "50_200": "50–200/mo",
  "200_1000": "200–1,000/mo",
  "1000_plus": "1,000+/mo",
};

export const REVENUE_LABELS: Record<string, string> = {
  pre_revenue: "Pre-revenue",
  under_1l: "Under ₹1L",
  "1l_5l": "₹1–5L",
  "5l_25l": "₹5–25L",
  "25l_plus": "₹25L+",
};

export const EXPORT_LABELS: Record<string, string> = {
  never: "Never exported",
  occasionally: "Some export",
  regularly: "Exports regularly",
};

function pick<T extends string>(
  value: string | string[] | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

export function parseApplicationFilters(
  raw: Record<string, string | string[] | undefined>,
): ApplicationFilters {
  return {
    status: pick(raw.status, STATUS_FILTERS, "all"),
    kind: pick(raw.kind, KIND_FILTERS, "any"),
    ready: pick(raw.ready, READY_FILTERS, "any"),
    sort: pick(raw.sort, APPLICATION_SORTS, "oldest"),
  };
}

/**
 * URL for the current filters with one dimension changed. Clicking the active
 * chip clears it, and neutral values are omitted from the query string.
 */
export function buildApplicationFilterHref<K extends keyof ApplicationFilters>(
  current: ApplicationFilters,
  q: string,
  key: K,
  value: ApplicationFilters[K],
): string {
  const next: ApplicationFilters = { ...current, [key]: value };
  if (current[key] === value) next[key] = NEUTRAL[key];

  const params = new URLSearchParams();
  if (q) params.set("q", q);
  for (const k of ["status", "kind", "ready", "sort"] as const) {
    if (next[k] !== NEUTRAL[k]) params.set(k, next[k]);
  }
  const qs = params.toString();
  return qs ? `/admin/first-hundred?${qs}` : "/admin/first-hundred";
}
