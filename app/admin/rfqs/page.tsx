import { count, desc, eq, ilike, isNotNull, or, sql } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { b2bProfiles, rfqQuotes, rfqs } from "@/lib/db/schema";
import { formatDate, formatNumber } from "@/lib/i18n/format";

export const metadata = { title: "RFQs — Admin" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type StatusFilter = "all" | "open" | "awarded" | "closed" | "cancelled" | "flagged";

/**
 * /admin/rfqs — Plan P6.C008.
 *
 * RFQ oversight queue. Filter by status; the "Flagged" filter
 * surfaces rows the admin has manually marked suspicious. Each
 * row shows the buyer's business + the matched-seller count + a
 * tally of invited / submitted / accepted quotes so an admin
 * scanning for tire-kickers can spot patterns fast.
 */
export default async function AdminRfqsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/rfqs");
  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const filter = isFilter(raw.status) ? raw.status : "all";

  const conditions = [];
  if (q.length > 0) {
    conditions.push(
      or(ilike(rfqs.categorySlug, `%${q}%`), ilike(b2bProfiles.businessName, `%${q}%`)),
    );
  }
  if (filter === "open") conditions.push(eq(rfqs.status, "open"));
  if (filter === "awarded") conditions.push(eq(rfqs.status, "awarded"));
  if (filter === "closed") conditions.push(eq(rfqs.status, "closed"));
  if (filter === "cancelled") conditions.push(eq(rfqs.status, "cancelled"));
  if (filter === "flagged") conditions.push(isNotNull(rfqs.flaggedAt));

  const where = conditions.length > 0 ? sql.join(conditions, sql` AND `) : undefined;

  const rows = await db
    .select({
      id: rfqs.id,
      status: rfqs.status,
      categorySlug: rfqs.categorySlug,
      quantity: rfqs.quantity,
      destinationCountry: rfqs.destinationCountry,
      createdAt: rfqs.createdAt,
      flaggedAt: rfqs.flaggedAt,
      buyerBusinessName: b2bProfiles.businessName,
      buyerCountry: b2bProfiles.country,
    })
    .from(rfqs)
    .innerJoin(b2bProfiles, eq(b2bProfiles.id, rfqs.b2bProfileId))
    .where(where)
    .orderBy(desc(rfqs.createdAt))
    .limit(200);

  // Quote counts per RFQ — one round-trip across the page slice.
  const ids = rows.map((r) => r.id);
  const quoteCounts = new Map<string, { invited: number; submitted: number; accepted: number }>();
  if (ids.length > 0) {
    const buckets = await db
      .select({
        rfqId: rfqQuotes.rfqId,
        status: rfqQuotes.status,
        n: count(),
      })
      .from(rfqQuotes)
      .where(
        sql`${rfqQuotes.rfqId} = ANY(${sql.raw(`ARRAY[${ids.map((id) => `'${id}'`).join(",")}]::uuid[]`)})`,
      )
      .groupBy(rfqQuotes.rfqId, rfqQuotes.status);
    for (const row of buckets) {
      const cur = quoteCounts.get(row.rfqId) ?? { invited: 0, submitted: 0, accepted: 0 };
      if (row.status === "invited") cur.invited = Number(row.n);
      if (row.status === "submitted") cur.submitted = Number(row.n);
      if (row.status === "accepted") cur.accepted = Number(row.n);
      quoteCounts.set(row.rfqId, cur);
    }
  }

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="font-serif text-h1">RFQs</h1>
        <span className="text-body-sm text-stone">{rows.length} shown</span>
      </header>

      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        <input type="hidden" name="status" value={filter === "all" ? "" : filter} />
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Category slug or buyer business name…"
          aria-label="Search RFQs"
          className="border-mist bg-paper focus:border-ink text-body-sm w-full max-w-md rounded-card border px-3 py-2 outline-none"
        />
        <button
          type="submit"
          className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border px-4 py-2 transition-colors"
        >
          Search
        </button>
      </form>

      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Status">
        {(["all", "open", "awarded", "closed", "cancelled", "flagged"] as const).map((s) => (
          <Link
            key={s}
            href={s === "all" ? "/admin/rfqs" : `/admin/rfqs?status=${s}`}
            className={`text-body-sm rounded-full border px-3 py-1.5 transition-colors ${
              filter === s
                ? "bg-ink text-paper border-ink"
                : "border-mist bg-paper text-ink hover:border-ink"
            }`}
          >
            {labelFor(s)}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No RFQs match."
            description="Loosen the filter or try a different search term."
          />
        </Card>
      ) : (
        <Card inset="none">
          <ul className="divide-mist flex flex-col divide-y">
            {rows.map((r) => {
              const c = quoteCounts.get(r.id) ?? { invited: 0, submitted: 0, accepted: 0 };
              return (
                <li key={r.id}>
                  <Link
                    href={`/admin/rfqs/${r.id}`}
                    className="hover:bg-bone/40 flex flex-col gap-2 p-4 md:flex-row md:items-baseline md:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h2 className="font-serif text-h4">{r.categorySlug}</h2>
                        <StatusPill status={r.status} />
                        {r.flaggedAt && (
                          <span className="bg-madder/15 text-madder border-madder/40 text-caption rounded-full border px-2 py-0.5">
                            Flagged
                          </span>
                        )}
                      </div>
                      <p className="text-body-sm text-stone mt-1">
                        {r.buyerBusinessName} · {r.buyerCountry} → {r.destinationCountry} ·{" "}
                        {formatNumber(r.quantity)} units
                      </p>
                    </div>
                    <div className="text-end">
                      <p className="text-caption text-stone tabular-nums">
                        {c.invited}↗ · {c.submitted}✓ · {c.accepted}★
                      </p>
                      <p className="text-caption text-stone">{formatDate(r.createdAt)}</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}

function isFilter(v: string | string[] | undefined): v is StatusFilter {
  return (
    v === "all" ||
    v === "open" ||
    v === "awarded" ||
    v === "closed" ||
    v === "cancelled" ||
    v === "flagged"
  );
}

function labelFor(f: StatusFilter): string {
  if (f === "all") return "All";
  if (f === "open") return "Open";
  if (f === "awarded") return "Awarded";
  if (f === "closed") return "Closed";
  if (f === "cancelled") return "Cancelled";
  return "Flagged";
}

function StatusPill({ status }: { status: "open" | "awarded" | "closed" | "cancelled" }) {
  const map: Record<typeof status, { label: string; classes: string }> = {
    open: { label: "Open", classes: "bg-amber/15 text-amber" },
    awarded: { label: "Awarded", classes: "bg-sage text-paper" },
    closed: { label: "Closed", classes: "bg-mist/40 text-stone" },
    cancelled: { label: "Cancelled", classes: "bg-madder/15 text-madder" },
  };
  const { label, classes } = map[status];
  return (
    <span className={`text-caption inline-flex items-center rounded-full px-2 py-0.5 ${classes}`}>
      {label}
    </span>
  );
}
