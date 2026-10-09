import { and, asc, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { foundingApplications } from "@/lib/db/schema";
import { reviewFoundingApplication } from "@/lib/founding/admin-actions";
import { COHORT_SIZE } from "@/lib/founding/content";
import {
  APPLICATION_STATUSES,
  type ApplicationFilters,
  buildApplicationFilterHref,
  EXPORT_LABELS,
  KIND_LABELS,
  KIND_OPTIONS,
  PRODUCTION_LABELS,
  parseApplicationFilters,
  READY_OPTIONS,
  REVENUE_LABELS,
  SORT_OPTIONS,
  STATUS_LABELS,
  STATUS_OPTIONS,
} from "@/lib/founding/review";
import { formatDate } from "@/lib/i18n/format";

export const metadata = { title: "The First Hundred — Admin" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /admin/first-hundred — the cohort review queue.
 *
 * Default sort is longest-waiting rather than newest, because the applicant
 * who has been sitting unread the longest is the one owed an answer. The
 * page promises a reply within two weeks; this ordering is what makes that
 * promise keepable.
 */
export default async function AdminFirstHundredPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  // Page-level check: layouts don't re-run on client navigation, so the
  // layout's requireAdmin alone doesn't guard this page's data.
  await requireAdmin("/admin/first-hundred");
  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const filters = parseApplicationFilters(raw);

  const conditions: SQL[] = [];
  if (q.length > 0) {
    const term = `%${q}%`;
    const search = or(
      ilike(foundingApplications.brandName, term),
      ilike(foundingApplications.fullName, term),
      ilike(foundingApplications.email, term),
      ilike(foundingApplications.phone, term),
      ilike(foundingApplications.city, term),
      ilike(foundingApplications.state, term),
    );
    if (search) conditions.push(search);
  }

  if (filters.status !== "all") {
    conditions.push(eq(foundingApplications.status, filters.status as never));
  }
  if (filters.kind !== "any") {
    conditions.push(eq(foundingApplications.applicantKind, filters.kind as never));
  }
  if (filters.ready === "sample_ready") {
    conditions.push(eq(foundingApplications.canShipSamples, true));
  }
  if (filters.ready === "has_docs") {
    const anyDoc = or(eq(foundingApplications.hasGst, true), eq(foundingApplications.hasIec, true));
    if (anyDoc) conditions.push(anyDoc);
  }
  if (filters.ready === "no_docs") {
    const noDocs = and(
      eq(foundingApplications.hasGst, false),
      eq(foundingApplications.hasIec, false),
    );
    if (noDocs) conditions.push(noDocs);
  }
  if (filters.ready === "exports_already") {
    conditions.push(eq(foundingApplications.exportExperience, "regularly"));
  }

  const orderBy =
    filters.sort === "newest"
      ? [desc(foundingApplications.createdAt)]
      : filters.sort === "score"
        ? [desc(foundingApplications.adminScore), asc(foundingApplications.createdAt)]
        : [asc(foundingApplications.createdAt)];

  const [rows, counts] = await Promise.all([
    db
      .select()
      .from(foundingApplications)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(...orderBy)
      .limit(200),
    db
      .select({
        status: foundingApplications.status,
        n: sql<number>`count(*)::int`,
      })
      .from(foundingApplications)
      .groupBy(foundingApplications.status),
  ]);

  const byStatus = new Map(counts.map((c) => [c.status, c.n]));
  const selected = byStatus.get("selected") ?? 0;
  const unread = byStatus.get("new") ?? 0;
  const total = counts.reduce((sum, c) => sum + c.n, 0);

  return (
    <div>
      <header className="mb-6">
        <h1 className="font-serif text-h1">The First Hundred</h1>
        <p className="text-body-sm text-stone mt-2">
          {selected} of {COHORT_SIZE} seats filled · {unread} unread · {total} applications in total
        </p>
      </header>

      <form method="get" className="mb-6 flex flex-wrap items-center gap-2">
        {filters.status !== "all" && <input type="hidden" name="status" value={filters.status} />}
        {filters.kind !== "any" && <input type="hidden" name="kind" value={filters.kind} />}
        {filters.ready !== "any" && <input type="hidden" name="ready" value={filters.ready} />}
        {filters.sort !== "oldest" && <input type="hidden" name="sort" value={filters.sort} />}
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Brand, name, email, phone, or place…"
          aria-label="Search applications"
          className="border-mist bg-paper focus:border-ink text-body-sm w-full max-w-md rounded-card border px-3 py-2 outline-none"
        />
        <button
          type="submit"
          className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border px-4 py-2 transition-colors"
        >
          Search
        </button>
      </form>

      <div className="mb-6 flex flex-col gap-3">
        <FilterRow
          label="Status"
          options={STATUS_OPTIONS}
          active={filters.status}
          filters={filters}
          q={q}
          param="status"
        />
        <FilterRow
          label="Kind"
          options={KIND_OPTIONS}
          active={filters.kind}
          filters={filters}
          q={q}
          param="kind"
        />
        <FilterRow
          label="Ready"
          options={READY_OPTIONS}
          active={filters.ready}
          filters={filters}
          q={q}
          param="ready"
        />
        <FilterRow
          label="Sort"
          options={SORT_OPTIONS}
          active={filters.sort}
          filters={filters}
          q={q}
          param="sort"
        />
      </div>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No applications match."
            description="Loosen a filter, or wait for the first ones to land."
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((a) => (
            <li key={a.id}>
              <Card>
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-serif text-h3 text-ink">{a.brandName}</h2>
                    <p className="text-body-sm text-stone mt-1">
                      {a.fullName} · {a.city}, {a.state}
                    </p>
                    <p className="text-caption text-stone mt-0.5 font-mono">
                      {a.email} · {a.phone}
                    </p>
                  </div>
                  <div className="text-end">
                    <StatusPill status={a.status} />
                    <p className="text-caption text-stone mt-1.5">
                      Applied {formatDate(a.createdAt)}
                    </p>
                    {a.adminScore && (
                      <p className="text-caption text-ink mt-0.5">Scored {a.adminScore}/5</p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Tag>{KIND_LABELS[a.applicantKind] ?? a.applicantKind}</Tag>
                  <Tag>{a.categoryPrimary.replace(/-/g, " ")}</Tag>
                  <Tag>{PRODUCTION_LABELS[a.productionBand] ?? a.productionBand}</Tag>
                  {a.revenueBand && <Tag>{REVENUE_LABELS[a.revenueBand] ?? a.revenueBand}</Tag>}
                  <Tag>{EXPORT_LABELS[a.exportExperience] ?? a.exportExperience}</Tag>
                  {a.hasGst && <Tag tone="sage">GST</Tag>}
                  {a.hasIec && <Tag tone="sage">IEC</Tag>}
                  {a.canShipSamples && <Tag tone="sage">Sample ready</Tag>}
                  {a.yearsMaking !== null && <Tag>{a.yearsMaking} yrs</Tag>}
                  {a.teamSize !== null && <Tag>{a.teamSize} people</Tag>}
                </div>

                <div className="border-mist mt-4 border-t pt-4">
                  <p className="text-label text-stone mb-1.5 uppercase tracking-[1.5px]">
                    What they make
                  </p>
                  <p className="text-body-sm text-ink whitespace-pre-line leading-relaxed">
                    {a.productStory}
                  </p>
                  {a.whyHaat && (
                    <>
                      <p className="text-label text-stone mb-1.5 mt-4 uppercase tracking-[1.5px]">
                        Why haat
                      </p>
                      <p className="text-body-sm text-ink whitespace-pre-line leading-relaxed">
                        {a.whyHaat}
                      </p>
                    </>
                  )}
                </div>

                {(a.website || a.instagram || a.otherPlatforms) && (
                  <p className="text-caption text-stone mt-3">
                    {[a.website, a.instagram, a.otherPlatforms].filter(Boolean).join(" · ")}
                  </p>
                )}

                <form
                  action={reviewFoundingApplication}
                  className="border-mist mt-4 flex flex-wrap items-end gap-3 border-t pt-4"
                >
                  <input type="hidden" name="id" value={a.id} />
                  <label className="block">
                    <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                      Status
                    </span>
                    <select
                      name="status"
                      defaultValue={a.status}
                      className="border-mist bg-paper focus:border-ink text-body-sm h-10 rounded-card border px-3 outline-none"
                    >
                      {APPLICATION_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                      Score
                    </span>
                    <select
                      name="adminScore"
                      defaultValue={a.adminScore ? String(a.adminScore) : ""}
                      className="border-mist bg-paper focus:border-ink text-body-sm h-10 rounded-card border px-3 outline-none"
                    >
                      <option value="">—</option>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block min-w-[240px] flex-1">
                    <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                      Internal note
                    </span>
                    <input
                      type="text"
                      name="adminNote"
                      defaultValue={a.adminNote ?? ""}
                      maxLength={2000}
                      placeholder="Why yes, why no, what to ask on the call"
                      className="border-mist bg-paper focus:border-ink text-body-sm h-10 w-full rounded-card border px-3 outline-none"
                    />
                  </label>
                  <button
                    type="submit"
                    className="bg-ink text-paper text-body-sm hover:bg-ink-soft h-10 rounded-card px-4 font-medium transition-colors"
                  >
                    Save
                  </button>
                </form>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FilterRow<K extends keyof ApplicationFilters>({
  label,
  options,
  active,
  filters,
  q,
  param,
}: {
  label: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  active: string;
  filters: ApplicationFilters;
  q: string;
  param: K;
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <span className="text-label text-stone w-14 shrink-0 uppercase tracking-[1.5px]">
        {label}
      </span>
      <nav className="flex flex-wrap gap-2" aria-label={`${label} filter`}>
        {options.map((o) => {
          const isActive = active === o.value;
          return (
            <Link
              key={o.value}
              href={buildApplicationFilterHref(filters, q, param, o.value as ApplicationFilters[K])}
              aria-current={isActive ? "true" : undefined}
              className={`text-body-sm rounded-full border px-3 py-1.5 transition-colors ${
                isActive
                  ? "bg-ink text-paper border-ink"
                  : "border-mist bg-paper text-ink hover:border-ink"
              }`}
            >
              {o.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const tone =
    status === "selected"
      ? "border-sage text-sage"
      : status === "shortlisted"
        ? "border-indigo text-indigo"
        : status === "declined" || status === "withdrawn"
          ? "border-mist text-stone"
          : "border-amber text-amber";
  return (
    <span
      className={`rounded-pill border px-2.5 py-0.5 text-caption uppercase tracking-[1px] ${tone}`}
    >
      {STATUS_LABELS[status as keyof typeof STATUS_LABELS] ?? status}
    </span>
  );
}

function Tag({ children, tone }: { children: React.ReactNode; tone?: "sage" }) {
  return (
    <span
      className={`text-caption rounded-full border px-2 py-0.5 ${
        tone === "sage" ? "border-sage/40 text-sage bg-sage/5" : "border-mist text-stone"
      }`}
    >
      {children}
    </span>
  );
}
