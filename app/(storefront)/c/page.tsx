import { and, asc, count, eq, isNotNull } from "drizzle-orm";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CategoryVoteCard } from "@/components/requests/CategoryVoteCard";
import { SuggestionForm } from "@/components/requests/SuggestionForm";
import { categoryHero } from "@/lib/buyer/category-images";
import { onlyLiveCategories } from "@/lib/categories/live";
import { loadRequestableCategories } from "@/lib/category-requests/queries";
import { db } from "@/lib/db/client";
import { categories, products } from "@/lib/db/schema";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  title: "Categories",
  description:
    "Browse haat's craft categories — handwoven textiles, apparel, jewellery, and leather & bags — and vote for what we stock next, right on this page.",
  alternates: { canonical: `${siteInfo.url}/c` },
};

/**
 * /c — the categories landing. A flat list of every active category with
 * its kicker + intro line, so a buyer can decide where to start when they
 * tap "Categories" in the nav and have no prior intent.
 *
 * Quiet visual treatment — same tinted-card pattern as the homepage
 * portals — so this surface stays editorial rather than turning into a
 * dense department-store grid.
 */
export default async function CategoriesIndexPage() {
  // We're starting small: only the live categories appear in browse. The
  // rest collect demand at /requests rather than showing empty shelves.
  const allActive = await db
    .select({
      slug: categories.slug,
      nameEn: categories.nameEn,
      descriptionEn: categories.descriptionEn,
      heroImage: categories.heroImage,
    })
    .from(categories)
    .where(eq(categories.active, true))
    .orderBy(asc(categories.position));
  const rows = onlyLiveCategories(allActive);

  // "More crafts" — the catch-all for custom-category listings. Only show
  // the tile when there's something behind it.
  const [moreCrafts] = await db
    .select({ n: count() })
    .from(products)
    .where(and(eq(products.status, "published"), isNotNull(products.customCategory)));
  const hasMoreCrafts = (moreCrafts?.n ?? 0) > 0;

  // Not-yet-live categories collect demand right here on the page — upvote +
  // suggest, no extra hop.
  const requestable = await loadRequestableCategories();

  const tints = [
    "var(--color-indigo-l)",
    "var(--color-clay-l)",
    "var(--color-sage-l)",
    "var(--color-bone-d)",
  ];

  return (
    <main className="mx-auto max-w-[1280px] px-6 py-12 md:px-8 md:py-16">
      <header className="mb-12 md:mb-16">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Categories</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Start with a craft.
        </h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          Every category is a vantage on India's making traditions. Pick one and the filters do the
          rest.
        </p>
      </header>

      {rows.length === 0 ? (
        <p className="text-body text-stone">No categories live yet.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((c, i) => {
            const hero = categoryHero(c.slug, c.heroImage);
            return (
              <li key={c.slug}>
                <Link href={`/c/${c.slug}`} className="group block">
                  <div
                    className="rounded-card border-mist relative mb-4 aspect-[4/5] overflow-hidden border"
                    style={hero ? undefined : { backgroundColor: tints[i % tints.length] }}
                  >
                    {hero ? (
                      <Image
                        src={hero}
                        alt={c.nameEn}
                        fill
                        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                        className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <span
                        aria-hidden
                        className="font-serif text-ink/15 absolute inset-0 flex items-center justify-center text-[64px] leading-none"
                      >
                        {c.nameEn.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <h2 className="font-serif text-h3 text-ink group-hover:text-madder transition-colors">
                    {c.nameEn}
                  </h2>
                  {c.descriptionEn && (
                    <p className="text-body-sm text-stone mt-2 line-clamp-2 leading-relaxed">
                      {c.descriptionEn}
                    </p>
                  )}
                </Link>
              </li>
            );
          })}
          {hasMoreCrafts && (
            <li>
              <Link href="/c/more-crafts" className="group block">
                <div className="rounded-card border-mist bg-bone-d relative mb-4 flex aspect-[4/5] items-center justify-center overflow-hidden border">
                  <span aria-hidden className="font-serif text-ink/20 text-[56px] leading-none">
                    +
                  </span>
                </div>
                <h2 className="font-serif text-h3 text-ink group-hover:text-madder transition-colors">
                  More crafts
                </h2>
                <p className="text-body-sm text-stone mt-2 line-clamp-2 leading-relaxed">
                  Tech, tools, and the long tail of what India's makers create.
                </p>
              </Link>
            </li>
          )}
        </ul>
      )}

      {requestable.length > 0 && (
        <section id="vote" className="border-mist mt-20 border-t pt-12 md:mt-24">
          <h2 className="font-serif text-h2 text-ink leading-tight">Help us decide what's next</h2>
          <p className="text-body text-stone mt-3 max-w-prose leading-relaxed">
            We're starting small. Tap a craft to upvote it — we expand based on what you actually
            ask for.
          </p>

          {/* Photo cards, same visual DNA as the live tiles above — the
              whole card is the vote. */}
          <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-4">
            {requestable.map((c) => (
              <li key={c.slug}>
                <CategoryVoteCard
                  slug={c.slug}
                  nameEn={c.nameEn}
                  descriptionEn={c.descriptionEn}
                  heroUrl={categoryHero(c.slug, c.heroImage)}
                  votes={c.votes}
                  voted={c.voted}
                />
              </li>
            ))}
          </ul>

          <div className="border-mist bg-paper rounded-card mt-10 max-w-2xl border p-6 md:p-8">
            <h3 className="font-serif text-h3 text-ink leading-tight">
              Looking for something not here?
            </h3>
            <p className="text-body text-stone mt-2 mb-5 leading-relaxed">
              Name the craft, the region, or the exact piece you're after. Optional, but the more
              specific the better.
            </p>
            <SuggestionForm />
          </div>
        </section>
      )}
    </main>
  );
}
