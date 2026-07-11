import { and, asc, count, eq, isNotNull } from "drizzle-orm";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CategoryVoteCard } from "@/components/requests/CategoryVoteCard";
import { SuggestionForm } from "@/components/requests/SuggestionForm";
import { CATEGORY_WORLDS, categoryTagline, categoryWorld } from "@/lib/buyer/category-copy";
import { categoryHero } from "@/lib/buyer/category-images";
import { onlyLiveCategories } from "@/lib/categories/live";
import { loadRequestableCategories } from "@/lib/category-requests/queries";
import { db } from "@/lib/db/client";
import { categories, products } from "@/lib/db/schema";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  title: "Categories",
  description:
    "haat specialises in two worlds made in India — fabric & textiles (saris, garments, home textiles) and jewellery & gems (loose gemstones, necklaces, sets). Browse, and vote for what we stock next.",
  alternates: { canonical: `${siteInfo.url}/c` },
};

type LiveRow = {
  slug: string;
  nameEn: string;
  descriptionEn: string | null;
  heroImage: string | null;
};

const TINTS = [
  "var(--color-indigo-l)",
  "var(--color-clay-l)",
  "var(--color-sage-l)",
  "var(--color-bone-d)",
];

/** One compact category tile — 4:3 image, name, and a well-defined tagline. */
function CategoryTile({ row, tintIndex }: { row: LiveRow; tintIndex: number }) {
  const hero = categoryHero(row.slug, row.heroImage);
  const tagline = categoryTagline(row.slug, row.descriptionEn);
  return (
    <Link href={`/c/${row.slug}`} className="group block">
      <div
        className="rounded-card border-mist relative mb-3 aspect-[4/3] overflow-hidden border"
        style={hero ? undefined : { backgroundColor: TINTS[tintIndex % TINTS.length] }}
      >
        {hero ? (
          <Image
            src={hero}
            alt={row.nameEn}
            fill
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
        ) : (
          <span
            aria-hidden
            className="font-serif text-ink/15 absolute inset-0 flex items-center justify-center text-[44px] leading-none"
          >
            {row.nameEn.charAt(0).toUpperCase()}
          </span>
        )}
      </div>
      <h3 className="font-serif text-h4 text-ink group-hover:text-madder leading-snug transition-colors">
        {row.nameEn}
      </h3>
      {tagline && (
        <p className="text-body-sm text-stone mt-1 line-clamp-2 leading-relaxed">{tagline}</p>
      )}
    </Link>
  );
}

/**
 * /c — the categories landing. haat is deliberately narrow, so this page
 * showcases the two worlds we specialise in (fabric & textiles, jewellery &
 * gems) as named sections of compact tiles, then invites buyers to vote for
 * what we carry next and tell us what to build.
 */
export default async function CategoriesIndexPage() {
  // Only the live categories appear in browse; the rest collect demand below.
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

  const requestable = await loadRequestableCategories();

  const otherRows = rows.filter((c) => categoryWorld(c.slug) === "other");

  return (
    <main className="mx-auto max-w-[1280px] px-6 py-12 md:px-8 md:py-16">
      <header className="mb-10 md:mb-14">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Categories</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Two worlds, made in India.
        </h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          We keep haat narrow and go deep: handwoven fabric &amp; textiles, and jewellery &amp; gems
          — every piece from a verified maker. Pick a shelf, or vote for what we carry next.
        </p>
      </header>

      {rows.length === 0 ? (
        <p className="text-body text-stone">No categories live yet.</p>
      ) : (
        <div className="flex flex-col gap-14 md:gap-16">
          {CATEGORY_WORLDS.map((world) => {
            const worldRows = rows.filter((c) => categoryWorld(c.slug) === world.key);
            if (worldRows.length === 0) return null;
            return (
              <section key={world.key}>
                <div className="mb-6 max-w-prose">
                  <h2 className="font-serif text-h2 text-ink leading-tight">{world.title}</h2>
                  <p className="text-body-sm text-stone mt-2 leading-relaxed">{world.blurb}</p>
                </div>
                <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-6 lg:grid-cols-4">
                  {worldRows.map((c, i) => (
                    <li key={c.slug}>
                      <CategoryTile row={c} tintIndex={i} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}

          {(otherRows.length > 0 || hasMoreCrafts) && (
            <section>
              <h2 className="font-serif text-h3 text-ink mb-6 leading-tight">Also on haat</h2>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-6 lg:grid-cols-4">
                {otherRows.map((c, i) => (
                  <li key={c.slug}>
                    <CategoryTile row={c} tintIndex={i} />
                  </li>
                ))}
                {hasMoreCrafts && (
                  <li>
                    <Link href="/c/more-crafts" className="group block">
                      <div className="rounded-card border-mist bg-bone-d relative mb-3 flex aspect-[4/3] items-center justify-center overflow-hidden border">
                        <span
                          aria-hidden
                          className="font-serif text-ink/20 text-[44px] leading-none"
                        >
                          +
                        </span>
                      </div>
                      <h3 className="font-serif text-h4 text-ink group-hover:text-madder leading-snug transition-colors">
                        More crafts
                      </h3>
                      <p className="text-body-sm text-stone mt-1 line-clamp-2 leading-relaxed">
                        The long tail of what India's makers create.
                      </p>
                    </Link>
                  </li>
                )}
              </ul>
            </section>
          )}
        </div>
      )}

      {requestable.length > 0 && (
        <section id="vote" className="border-mist mt-16 border-t pt-12 md:mt-20">
          <h2 className="font-serif text-h2 text-ink leading-tight">Help us decide what's next</h2>
          <p className="text-body text-stone mt-3 max-w-prose leading-relaxed">
            We expand based on what you actually ask for. Tap a craft to upvote it.
          </p>

          <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-4">
            {requestable.map((c) => (
              <li key={c.slug}>
                <CategoryVoteCard
                  slug={c.slug}
                  nameEn={c.nameEn}
                  descriptionEn={categoryTagline(c.slug, c.descriptionEn)}
                  heroUrl={categoryHero(c.slug, c.heroImage)}
                  votes={c.votes}
                  voted={c.voted}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Feedback capture — deliberately prominent so buyers actually use it. */}
      <section className="border-mist bg-bone-d rounded-card mt-14 border p-6 md:mt-16 md:p-10">
        <h2 className="font-serif text-h2 text-ink leading-tight">
          Tell us what to carry — or how to be better.
        </h2>
        <p className="text-body text-stone mt-3 mb-6 max-w-2xl leading-relaxed">
          Looking for a craft we don't have yet? Have an idea to make haat better — a size, a
          region, something about checkout? Tell us in a line. We read every note, and it shapes
          what we build and stock next.
        </p>
        <div className="max-w-2xl">
          <SuggestionForm />
        </div>
      </section>
    </main>
  );
}
