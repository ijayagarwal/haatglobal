import { desc, eq, ilike, isNotNull, or, sql } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { db } from "@/lib/db/client";
import { sellers, users } from "@/lib/db/schema";
import { formatDate, formatNumber } from "@/lib/i18n/format";

export const metadata = { title: "Sellers — Admin" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

type FilterKey = "all" | "trade" | "verified" | "new" | "suspended" | "overridden";

/**
 * /admin/sellers — Plan P6.C003.
 *
 * Searchable seller list with the four states an admin actually
 * cares about: tier, suspension, override, signup recency. Click
 * through to a detail page for tier override + suspend actions.
 */
export default async function AdminSellersPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const filter = isFilterKey(raw.filter) ? raw.filter : "all";

  const conditions = [];
  if (q.length > 0) {
    conditions.push(
      or(
        ilike(sellers.businessName, `%${q}%`),
        ilike(users.email, `%${q}%`),
        ilike(users.name, `%${q}%`),
      ),
    );
  }
  if (filter === "trade") conditions.push(eq(sellers.tier, "trade"));
  if (filter === "verified") conditions.push(eq(sellers.tier, "verified"));
  if (filter === "new") conditions.push(eq(sellers.tier, "new"));
  if (filter === "suspended") conditions.push(isNotNull(sellers.suspendedAt));
  if (filter === "overridden") conditions.push(isNotNull(sellers.tierOverrideAt));

  const where = conditions.length > 0 ? sql.join(conditions, sql` AND `) : undefined;

  const rows = await db
    .select({
      id: sellers.id,
      businessName: sellers.businessName,
      tier: sellers.tier,
      suspendedAt: sellers.suspendedAt,
      tierOverrideAt: sellers.tierOverrideAt,
      totalOrders: sellers.totalOrders,
      createdAt: sellers.createdAt,
      ownerName: users.name,
      ownerEmail: users.email,
    })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(where)
    .orderBy(desc(sellers.createdAt))
    .limit(200);

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="font-serif text-h1">Sellers</h1>
        <span className="text-body-sm text-stone">{rows.length} shown</span>
      </header>

      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        <input type="hidden" name="filter" value={filter === "all" ? "" : filter} />
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Business name, owner name, or email…"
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

      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Filters">
        {(["all", "trade", "verified", "new", "suspended", "overridden"] as const).map((f) => (
          <Link
            key={f}
            href={f === "all" ? "/admin/sellers" : `/admin/sellers?filter=${f}`}
            className={`text-body-sm rounded-full border px-3 py-1.5 transition-colors ${
              filter === f
                ? "bg-ink text-paper border-ink"
                : "border-mist bg-paper text-ink hover:border-ink"
            }`}
          >
            {labelFor(f)}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No sellers match."
            description="Loosen the filter or try a different search term."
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
                    </div>
                    <p className="text-body-sm text-stone mt-1">
                      {r.ownerName ?? r.ownerEmail ?? "Unknown owner"}
                      {r.ownerEmail && r.ownerName && (
                        <span className="text-stone/70 ms-2 font-mono">{r.ownerEmail}</span>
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

function isFilterKey(v: string | string[] | undefined): v is FilterKey {
  return (
    v === "all" ||
    v === "trade" ||
    v === "verified" ||
    v === "new" ||
    v === "suspended" ||
    v === "overridden"
  );
}

function labelFor(f: FilterKey): string {
  if (f === "all") return "All";
  if (f === "trade") return "Trade";
  if (f === "verified") return "haat verified";
  if (f === "new") return "New";
  if (f === "suspended") return "Suspended";
  return "Tier pinned";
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
