import { and, asc, desc, eq, ilike, isNotNull, isNull, or, type SQL } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  buildSellerFilterHref,
  FLAG_OPTIONS,
  parseSellerFilters,
  type SellerFilters,
  SORT_OPTIONS,
  STATUS_OPTIONS,
  TIER_OPTIONS,
} from "@/lib/admin/seller-filters";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers, users } from "@/lib/db/schema";
import { formatDate, formatNumber } from "@/lib/i18n/format";

export const metadata = { title: "Sellers — Admin" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /admin/sellers — Plan P6.C003.
 *
 * Searchable seller list. The filters compose rather than replace one
 * another: review status, tier, and an operational flag are three independent
 * questions, and an admin usually needs to ask two at once. "Pending review
 * AND no bank account on file" is the queue actually worth working, and the
 * old single mutually-exclusive chip row could not express it.
 */
export default async function AdminSellersPage({ searchParams }: { searchParams: SearchParams }) {
  // Page-level check: layouts don't re-run on client navigation, so the
  // layout's requireAdmin alone doesn't guard this page's data.
  await requireAdmin("/admin/sellers");
  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const filters = parseSellerFilters(raw);

  const conditions: SQL[] = [];
  if (q.length > 0) {
    const term = `%${q}%`;
    const search = or(
      ilike(sellers.businessName, term),
      ilike(users.email, term),
      ilike(users.name, term),
      ilike(users.phone, term),
    );
    if (search) conditions.push(search);
  }

  // Review status — the reason this page gets opened most mornings.
  if (filters.status === "pending") conditions.push(isNull(sellers.adminApprovedAt));
  if (filters.status === "approved") conditions.push(isNotNull(sellers.adminApprovedAt));
  if (filters.status === "suspended") conditions.push(isNotNull(sellers.suspendedAt));

  if (filters.tier !== "any") conditions.push(eq(sellers.tier, filters.tier));

  if (filters.flag === "overridden") conditions.push(isNotNull(sellers.tierOverrideAt));
  if (filters.flag === "no_bank") conditions.push(isNull(sellers.bankAccountId));
  if (filters.flag === "no_gst_iec") {
    const noDocs = and(eq(sellers.gstVerified, false), eq(sellers.iecVerified, false));
    if (noDocs) conditions.push(noDocs);
  }
  if (filters.flag === "incomplete") conditions.push(isNull(sellers.onboardingCompletedAt));
  if (filters.flag === "story_live") conditions.push(eq(sellers.storyPublished, true));
  if (filters.flag === "note_open") conditions.push(isNotNull(sellers.reviewNoteForSeller));

  const orderBy =
    filters.sort === "oldest"
      ? asc(sellers.createdAt)
      : filters.sort === "orders"
        ? desc(sellers.totalOrders)
        : desc(sellers.createdAt);

  const rows = await db
    .select({
      id: sellers.id,
      businessName: sellers.businessName,
      tier: sellers.tier,
      suspendedAt: sellers.suspendedAt,
      tierOverrideAt: sellers.tierOverrideAt,
      adminApprovedAt: sellers.adminApprovedAt,
      reviewNoteForSeller: sellers.reviewNoteForSeller,
      bankAccountId: sellers.bankAccountId,
      totalOrders: sellers.totalOrders,
      createdAt: sellers.createdAt,
      ownerName: users.name,
      ownerEmail: users.email,
      ownerPhone: users.phone,
    })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(orderBy)
    .limit(200);

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="font-serif text-h1">Sellers</h1>
        <span className="text-body-sm text-stone">
          {rows.length} shown
          {rows.length === 200 && " (first 200)"}
        </span>
      </header>

      <form method="get" className="mb-6 flex flex-wrap items-center gap-2">
        {/* Carry the active filters through a search, so searching inside a
            filtered view doesn't silently throw the filters away. */}
        {filters.status !== "all" && <input type="hidden" name="status" value={filters.status} />}
        {filters.tier !== "any" && <input type="hidden" name="tier" value={filters.tier} />}
        {filters.flag !== "any" && <input type="hidden" name="flag" value={filters.flag} />}
        {filters.sort !== "newest" && <input type="hidden" name="sort" value={filters.sort} />}
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Business name, owner, email, or phone…"
          aria-label="Search sellers"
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
          label="Review"
          options={STATUS_OPTIONS}
          active={filters.status}
          filters={filters}
          q={q}
          param="status"
        />
        <FilterRow
          label="Tier"
          options={TIER_OPTIONS}
          active={filters.tier}
          filters={filters}
          q={q}
          param="tier"
        />
        <FilterRow
          label="Needs"
          options={FLAG_OPTIONS}
          active={filters.flag}
          filters={filters}
          q={q}
          param="flag"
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
            title="No sellers match."
            description="Loosen a filter or try a different search term."
          />
        </Card>
      ) : (
        <Card inset="none">
          <ul className="divide-mist flex flex-col divide-y">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/admin/sellers/${r.id}`}
                  className="hover:bg-bone/40 flex flex-col gap-2 p-4 md:flex-row md:items-baseline md:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 className="font-serif text-h4">{r.businessName ?? "Unnamed shop"}</h2>
                      <TierPill tier={r.tier} />
                      {!r.adminApprovedAt && !r.suspendedAt && (
                        <span className="bg-amber/15 text-amber border-amber/40 text-caption rounded-full border px-2 py-0.5">
                          Pending review
                        </span>
                      )}
                      {r.suspendedAt && (
                        <span className="bg-madder/15 text-madder border-madder/40 text-caption rounded-full border px-2 py-0.5">
                          Suspended
                        </span>
                      )}
                      {r.tierOverrideAt && (
                        <span className="bg-amber/15 text-amber border-amber/40 text-caption rounded-full border px-2 py-0.5">
                          Tier pinned
                        </span>
                      )}
                      {r.reviewNoteForSeller && (
                        <span className="border-indigo/40 text-indigo text-caption rounded-full border px-2 py-0.5">
                          Note showing
                        </span>
                      )}
                      {!r.bankAccountId && (
                        <span className="border-mist text-stone text-caption rounded-full border px-2 py-0.5">
                          No bank
                        </span>
                      )}
                    </div>
                    <p className="text-body-sm text-stone mt-1">
                      {r.ownerName ?? r.ownerEmail ?? "Unknown owner"}
                      {r.ownerEmail && r.ownerName && (
                        <span className="text-stone/70 ms-2 font-mono">{r.ownerEmail}</span>
                      )}
                      {r.ownerPhone && (
                        <span className="text-stone/70 ms-2 font-mono">· {r.ownerPhone}</span>
                      )}
                    </p>
                  </div>
                  <div className="text-end">
                    <p className="text-label text-stone uppercase tracking-[1.5px]">Joined</p>
                    <p className="text-body-sm text-ink">{formatDate(r.createdAt)}</p>
                    <p className="text-caption text-stone mt-0.5">
                      {formatNumber(r.totalOrders)} orders
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function FilterRow<K extends keyof SellerFilters>({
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
  filters: SellerFilters;
  q: string;
  param: K;
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <span className="text-label text-stone w-16 shrink-0 uppercase tracking-[1.5px]">
        {label}
      </span>
      <nav className="flex flex-wrap gap-2" aria-label={`${label} filter`}>
        {options.map((o) => {
          const isActive = active === o.value;
          return (
            <Link
              key={o.value}
              href={buildSellerFilterHref(filters, q, param, o.value as SellerFilters[K])}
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

function TierPill({ tier }: { tier: "new" | "verified" | "trade" }) {
  if (tier === "trade") {
    return (
      <span className="bg-indigo text-paper text-caption rounded-full px-2 py-0.5">Trade</span>
    );
  }
  if (tier === "verified") {
    return (
      <span className="border-sage text-sage text-caption rounded-full border px-2 py-0.5">
        haat verified
      </span>
    );
  }
  return <span className="text-caption text-stone">New</span>;
}
