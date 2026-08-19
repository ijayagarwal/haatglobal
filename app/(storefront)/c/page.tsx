import { and, asc, count, eq, isNotNull } from "drizzle-orm";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CategoryVoteCard } from "@/components/requests/CategoryVoteCard";
import { SuggestionForm } from "@/components/requests/SuggestionForm";
import { categoryTagline } from "@/lib/buyer/category-copy";
import { categoryHero } from "@/lib/buyer/category-images";
import { onlyLiveCategories } from "@/lib/categories/live";
import { loadRequestableCategories } from "@/lib/category-requests/queries";
import { db } from "@/lib/db/client";
import { categories, products } from "@/lib/db/schema";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  title: "Shop by category",
  description:
    "Browse everything made in India on haat — handwoven textiles, apparel, jewellery, leather, and art & craft. Every piece from a verified maker.",
  alternates: { canonical: `${siteInfo.url}/c` },
};

type LiveRow = {
  slug: string;
  nameEn: string;
  descriptionEn: string | null;
  heroImage: string | null;
};

/**
 * /c — shop by category.
 *
 * Deliberately ONE grid. This page used to split the same handful of
 * categories across three headed sections ("Fabric & textiles", "Jewellery &
 * gems", "Also on haat"), each introduced by a display-size serif heading
 * and a blurb. That's a magazine contents page, not a shop directory: it
 * made five categories look like a site map, and a buyer scanning for
 * "jewellery" had to read prose to find it.
 *
 * A directory's job is to get someone out of it quickly. One grid, one
 * modest header, names in plain weight — the pattern every large marketplace
 * converged on because it works. The editorial voice lives on the category
 * pages themselves, where someone has already chosen to look.
 */
export default async function CategoriesIndexPage() {
  // Only live categories are browsable; the rest collect demand below.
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

  return (
    <main className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-14">
      <header className="mb-8 md:mb-10">
        {/* h2-scale, not display. This is a directory header, and an
            oversized one just pushes the actual categories below the fold. */}
        <h1 className="font-serif text-h2 text-ink leading-tight">Shop by category</h1>
        <p className="text-body-sm text-stone mt-2 max-w-prose">
          Every piece made in India, by a verified maker.
        </p>
      </header>

      {rows.length === 0 ? (
        <p className="text-body text-stone">No categories live yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-6 lg:grid-cols-4">
          {rows.map((c) => (
            <li key={c.slug}>
              <CategoryTile row={c} />
            </li>
          ))}
          {hasMoreCrafts && (
            <li>
              <Link href="/c/more-crafts" className="group block">
                <div className="rounded-card border-mist bg-bone-d relative mb-3 flex aspect-[4/3] items-center justify-center overflow-hidden border">
                  <span aria-hidden className="font-serif text-ink/20 text-[44px] leading-none">
                    +
                  </span>
                </div>
                <h2 className="text-body text-ink group-hover:text-madder font-medium leading-snug transition-colors">
                  More crafts
                </h2>
                <p className="text-body-sm text-stone mt-0.5 line-clamp-2 leading-relaxed">
                  The long tail of what India's makers create.
                </p>
              </Link>
            </li>
          )}
        </ul>
      )}

      {/* Demand capture, collapsed to one quiet block. Two separate shouting
          sections ("Help us decide what's next" + "Tell us what to carry")
          were asking for the same thing twice. */}
      <section id="vote" className="border-mist mt-14 border-t pt-10 md:mt-16">
        <div className="mb-6 max-w-prose">
          <h2 className="font-serif text-h4 text-ink leading-tight">
            Not seeing what you're after?
          </h2>
          <p className="text-body-sm text-stone mt-1.5 leading-relaxed">
            We expand based on what buyers actually ask for. Upvote a craft, or tell us in a line.
          </p>
        </div>

        {requestable.length > 0 && (
          <ul className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5 lg:grid-cols-4">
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
        )}

        <div className="max-w-2xl">
          <SuggestionForm />
        </div>
      </section>
    </main>
  );
}

/** One category tile — 4:3 image, plain-weight name, one line of context. */
function CategoryTile({ row }: { row: LiveRow }) {
  const hero = categoryHero(row.slug, row.heroImage);
  const tagline = categoryTagline(row.slug, row.descriptionEn);
  return (
    <Link href={`/c/${row.slug}`} className="group block">
      <div className="rounded-card border-mist bg-bone-d relative mb-3 aspect-[4/3] overflow-hidden border">
        {hero ? (
          <Image
            src={hero}
            alt=""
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
      {/* Plain weight, body size. A category name is a label to scan, not a
          headline to admire — serif display type here made five links read
          as five article titles. */}
      <h2 className="text-body text-ink group-hover:text-madder font-medium leading-snug transition-colors">
        {row.nameEn}
      </h2>
      {tagline && (
        <p className="text-body-sm text-stone mt-0.5 line-clamp-2 leading-relaxed">{tagline}</p>
      )}
    </Link>
  );
}
