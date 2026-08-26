import { and, desc, eq, ilike, isNotNull, or, sql } from "drizzle-orm";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { featureSellerStory, unfeatureSellerStory } from "@/lib/admin/seller-story-actions";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellerStories, sellers, users } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { sellerDisplayName } from "@/lib/seller/display-name";

export const metadata = {
  title: "Seller stories — Admin",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /admin/seller-stories — Plan P6.C019.
 *
 * Curation surface for the homepage "From the haat" strip. Admins
 * toggle `featuredAt` per story; featured stories lead the strip
 * on /. Search by name or business.
 */
export default async function AdminSellerStoriesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireAdmin("/admin/seller-stories");

  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q.trim() : "";

  const baseConditions = [eq(sellers.storyPublished, true), isNotNull(sellerStories.slug)];
  if (q.length > 0) {
    baseConditions.push(or(ilike(users.name, `%${q}%`), ilike(sellers.businessName, `%${q}%`))!);
  }

  const rows = await db
    .select({
      id: sellerStories.id,
      slug: sellerStories.slug,
      craft: sellerStories.craft,
      featuredAt: sellerStories.featuredAt,
      storyUpdatedAt: sellerStories.storyUpdatedAt,
      sellerCity: sellers.city,
      sellerState: sellers.state,
      sellerName: users.name,
      sellerBusinessName: sellers.businessName,
    })
    .from(sellerStories)
    .innerJoin(sellers, eq(sellers.id, sellerStories.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(...baseConditions))
    .orderBy(sql`${sellerStories.featuredAt} DESC NULLS LAST`, desc(sellerStories.storyUpdatedAt))
    .limit(200);

  const featuredCount = rows.filter((r) => r.featuredAt !== null).length;

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="font-serif text-h1">Seller stories</h1>
        <span className="text-body-sm text-stone">
          {featuredCount} featured · {rows.length} published
        </span>
      </header>

      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Name or business…"
          aria-label="Search seller stories"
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
            title="No published seller stories yet."
            description="Sellers must publish their story for it to appear here."
          />
        </Card>
      ) : (
        <Card inset="none">
          <ul className="divide-mist flex flex-col divide-y">
            {rows.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h2 className="font-serif text-h4">
                      {sellerDisplayName({
                        businessName: s.sellerBusinessName,
                        personalName: s.sellerName,
                      })}
                    </h2>
                    {s.featuredAt && (
                      <span className="border-ink bg-ink text-paper text-caption rounded-full border px-2 py-0.5 uppercase tracking-[1.5px]">
                        Featured
                      </span>
                    )}
                  </div>
                  <p className="text-body-sm text-stone mt-1">
                    {s.craft ?? "Craft TBD"}
                    {s.sellerCity && ` · ${s.sellerCity}`}
                    {s.sellerState && `, ${s.sellerState}`} · story updated{" "}
                    {formatDate(s.storyUpdatedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <a
                    href={`/sellers/${s.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
                  >
                    View story
                  </a>
                  {s.featuredAt ? (
                    <form action={unfeatureSellerStory}>
                      <input type="hidden" name="storyId" value={s.id} />
                      <button
                        type="submit"
                        className="border-mist text-body-sm text-ink hover:border-ink rounded-card border bg-paper px-3 py-1.5 transition-colors"
                      >
                        Unfeature
                      </button>
                    </form>
                  ) : (
                    <form action={featureSellerStory}>
                      <input type="hidden" name="storyId" value={s.id} />
                      <button
                        type="submit"
                        className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border bg-paper px-3 py-1.5 transition-colors"
                      >
                        Feature
                      </button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
