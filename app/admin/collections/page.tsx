import { asc, desc, ilike, or, sql } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  collectionStatus,
  collectionStatusHistogram,
  collectionStatusLabel,
} from "@/lib/admin/collection-status";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { collectionProducts, collections } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";

export const metadata = {
  title: "Collections — Admin",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /admin/collections — Plan P6.C016.
 *
 * Editorial CMS-lite: list every collection (draft + scheduled +
 * live), let admin click in to edit, schedule, feature, or
 * publish. Status histogram in the header surfaces what's
 * pending across the editorial pipeline.
 */
export default async function AdminCollectionsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireAdmin("/admin/collections");
  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q.trim() : "";

  const where =
    q.length > 0
      ? or(ilike(collections.nameEn, `%${q}%`), ilike(collections.slug, `%${q}%`))
      : undefined;

  const rows = await db
    .select({
      id: collections.id,
      slug: collections.slug,
      nameEn: collections.nameEn,
      kicker: collections.kicker,
      isFeatured: collections.isFeatured,
      publishedAt: collections.publishedAt,
      position: collections.position,
      updatedAt: collections.updatedAt,
      productCount: sql<number>`COUNT(${collectionProducts.productId})::int`,
    })
    .from(collections)
    .leftJoin(collectionProducts, sql`${collectionProducts.collectionId} = ${collections.id}`)
    .where(where)
    .groupBy(collections.id)
    .orderBy(asc(collections.position), desc(collections.updatedAt))
    .limit(200);

  const histogram = collectionStatusHistogram(rows);
  const featuredCount = rows.filter((r) => r.isFeatured).length;

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="font-serif text-h1">Collections</h1>
        <Link
          href="/admin/collections/new"
          className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border bg-paper px-4 py-2 transition-colors"
        >
          New collection
        </Link>
      </header>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {histogram.map((h) => (
          <div key={h.status} className="border-mist bg-paper rounded-card border p-4">
            <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">
              {collectionStatusLabel(h.status)}
            </p>
            <p className="font-serif text-h2 tabular-nums">{h.count}</p>
          </div>
        ))}
        <div className="border-mist bg-paper rounded-card border p-4">
          <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">Featured</p>
          <p className="font-serif text-h2 tabular-nums">{featuredCount}</p>
        </div>
      </div>

      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Name or slug…"
          aria-label="Search collections"
          className="border-mist bg-paper focus:border-ink text-body-sm w-full max-w-md rounded-card border px-3 py-2 outline-none"
        />
        <button
          type="submit"
          className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border px-4 py-2 transition-colors"
        >
          Search
        </button>
      </form>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No collections yet."
            description="Start with a Diwali Edit, or import the GI Treasures auto-pick."
          />
        </Card>
      ) : (
        <Card inset="none">
          <ul className="divide-mist flex flex-col divide-y">
            {rows.map((c) => {
              const status = collectionStatus(c.publishedAt);
              return (
                <li key={c.id}>
                  <Link
                    href={`/admin/collections/${c.id}`}
                    className="hover:bg-bone/40 flex flex-col gap-2 p-4 md:flex-row md:items-baseline md:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h2 className="font-serif text-h4">{c.nameEn}</h2>
                        <StatusPill status={status} />
                        {c.isFeatured && (
                          <span className="border-ink bg-ink text-paper text-caption rounded-full border px-2 py-0.5 uppercase tracking-[1.5px]">
                            Featured
                          </span>
                        )}
                      </div>
                      <p className="text-body-sm text-stone mt-1">
                        <span className="font-mono">{c.slug}</span> · {c.productCount}{" "}
                        {c.productCount === 1 ? "piece" : "pieces"}
                        {c.kicker && ` · ${c.kicker}`}
                      </p>
                    </div>
                    <div className="text-end">
                      {c.publishedAt && (
                        <p className="text-caption text-stone">
                          {status === "scheduled" ? "Goes live" : "Live since"}{" "}
                          {formatDate(c.publishedAt)}
                        </p>
                      )}
                      <p className="text-caption text-stone">Pos. {c.position}</p>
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

function StatusPill({ status }: { status: "draft" | "scheduled" | "published" }) {
  const map = {
    draft: { label: "Draft", classes: "bg-mist/40 text-stone" },
    scheduled: { label: "Scheduled", classes: "bg-amber/15 text-amber border border-amber/40" },
    published: { label: "Published", classes: "bg-sage text-paper" },
  } as const;
  const { label, classes } = map[status];
  return (
    <span className={`text-caption inline-flex items-center rounded-full px-2 py-0.5 ${classes}`}>
      {label}
    </span>
  );
}
