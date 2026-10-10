import { desc, eq, ilike, isNotNull, isNull, or, sql } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";

export const metadata = { title: "Users — Admin" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type FilterKey = "all" | "buyer" | "seller" | "b2b_buyer" | "admin" | "deleted";

/**
 * /admin/users — Plan P6.C004.
 *
 * User search across type / email / name. Soft-deleted users are
 * excluded by default; the "Deleted" filter surfaces them so the
 * admin can restore or wait for the 90d hard-delete sweep.
 */
export default async function AdminUsersPage({ searchParams }: { searchParams: SearchParams }) {
  // Page-level check: layouts don't re-run on client navigation, so the
  // layout's requireAdmin alone doesn't guard this page's data.
  await requireAdmin("/admin/users");
  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const filter = isFilterKey(raw.filter) ? raw.filter : "all";

  const conditions = [];
  if (q.length > 0) {
    conditions.push(or(ilike(users.email, `%${q}%`), ilike(users.name, `%${q}%`)));
  }
  if (filter === "buyer") conditions.push(eq(users.type, "buyer"));
  if (filter === "seller") conditions.push(eq(users.type, "seller"));
  if (filter === "b2b_buyer") conditions.push(eq(users.type, "b2b_buyer"));
  if (filter === "admin") conditions.push(eq(users.type, "admin"));
  if (filter === "deleted") {
    conditions.push(isNotNull(users.deletedAt));
  } else {
    conditions.push(isNull(users.deletedAt));
  }

  const where = conditions.length > 0 ? sql.join(conditions, sql` AND `) : undefined;

  const rows = await db
    .select({
      id: users.id,
      type: users.type,
      email: users.email,
      name: users.name,
      countryCode: users.countryCode,
      createdAt: users.createdAt,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(where)
    .orderBy(desc(users.createdAt))
    .limit(200);

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="font-serif text-h1">Users</h1>
        <span className="text-body-sm text-stone">{rows.length} shown</span>
      </header>

      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        <input type="hidden" name="filter" value={filter === "all" ? "" : filter} />
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Email or name…"
          aria-label="Search users"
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
        {(["all", "buyer", "seller", "b2b_buyer", "admin", "deleted"] as const).map((f) => (
          <Link
            key={f}
            href={f === "all" ? "/admin/users" : `/admin/users?filter=${f}`}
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
            title="No users match."
            description="Loosen the filter or try a different search term."
          />
        </Card>
      ) : (
        <Card inset="none">
          <ul className="divide-mist flex flex-col divide-y">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/admin/users/${r.id}`}
                  className="hover:bg-bone/40 flex flex-col gap-2 p-4 md:flex-row md:items-baseline md:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 className="font-serif text-h4">
                        {r.name ?? r.email ?? r.id.slice(0, 8)}
                      </h2>
                      <span className="bg-bone-d/40 text-stone text-caption rounded-full px-2 py-0.5 uppercase tracking-[1.5px]">
                        {r.type}
                      </span>
                      {r.deletedAt && (
                        <span className="bg-madder/15 text-madder border-madder/40 text-caption rounded-full border px-2 py-0.5">
                          Deleted {formatDate(r.deletedAt)}
                        </span>
                      )}
                    </div>
                    <p className="text-body-sm text-stone font-mono mt-1">{r.email ?? "—"}</p>
                  </div>
                  <div className="text-end">
                    <p className="text-label text-stone uppercase tracking-[1.5px]">Joined</p>
                    <p className="text-body-sm text-ink">{formatDate(r.createdAt)}</p>
                    <p className="text-caption text-stone">{r.countryCode ?? "—"}</p>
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
    v === "buyer" ||
    v === "seller" ||
    v === "b2b_buyer" ||
    v === "admin" ||
    v === "deleted"
  );
}

function labelFor(f: FilterKey): string {
  if (f === "all") return "All";
  if (f === "buyer") return "Buyers";
  if (f === "seller") return "Sellers";
  if (f === "b2b_buyer") return "B2B buyers";
  if (f === "admin") return "Admins";
  return "Deleted";
}
