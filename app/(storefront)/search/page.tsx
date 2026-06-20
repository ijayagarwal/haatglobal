import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/buyer/product/ProductCard";
import { SearchFilters } from "@/components/buyer/search/SearchFilters";
import { getProfile } from "@/lib/auth/session";
import { runSearch } from "@/lib/buyer/search";
import { buildSearchHref, PAGE_SIZE, parseSearchQuery } from "@/lib/buyer/search-query";
import { resolveCurrency } from "@/lib/preferences/currency";
import { getWishlistProductIds } from "@/lib/wishlist/query";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = {
  title: "Search",
  description:
    "Find the piece — Banarasi silks, Idukki cardamom, blue pottery. Search every named maker on haat.",
  robots: { index: false, follow: true },
};

/**
 * /search — Design System v2 §09 B-03-ish.
 *
 * Same spine as the category page: editorial header, sticky filter sidebar,
 * 3-column grid, "Load 24 more" via ?page=N+1. The data path is
 * `lib/buyer/search.ts` (pgvector ranking + in-memory sort/filter; Claude
 * re-rank is deferred to BACKLOG).
 *
 * Two modes:
 *   • Browse — no `q`. We list every published product newest-first; the
 *     filters + sort still apply. This is what /search lands on if a buyer
 *     clicks the search icon without typing.
 *   • Query — `q=...`. pgvector orders the top-100 by Euclidean distance
 *     against the query embedding; we then apply filter + sort and slice.
 */
export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const query = parseSearchQuery(raw);
  const profile = await getProfile();
  const [page, wishlistIds, displayCurrency] = await Promise.all([
    runSearch(query, PAGE_SIZE),
    getWishlistProductIds(profile?.id ?? null),
    resolveCurrency(),
  ]);
  const isAuthenticated = profile !== null;
  const clearAllHref = buildSearchHref({ q: query.q });
  const nextPageHref = page.hasMore ? buildSearchHref({ ...query, page: query.page + 1 }) : null;

  return (
    <article className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-14">
      <header className="mb-10 md:mb-14">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Search</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          {query.q ? `Results for “${query.q}”` : "The whole haat."}
        </h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          {query.q
            ? "Every match is a piece made in India, by hand, by someone we've verified."
            : "Browse every published listing. Filter, sort, follow your eye."}
        </p>
      </header>

      <div className="grid gap-10 md:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="md:sticky md:top-6 md:self-start">
          <SearchFilters
            query={query}
            resultCount={page.items.length}
            clearAllHref={clearAllHref}
          />
        </aside>

        <section>
          {page.items.length === 0 ? (
            <EmptyResults
              query={query.q}
              clearAllHref={clearAllHref}
              hasFilters={
                query.giOnly ||
                query.priceMinInr !== null ||
                query.priceMaxInr !== null ||
                query.tiers.length > 0 ||
                query.shipTo !== null
              }
            />
          ) : (
            <>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-3">
                {page.items.map((item) => (
                  <li key={item.id}>
                    <ProductCard
                      item={item}
                      initialSaved={wishlistIds.has(item.id)}
                      isAuthenticated={isAuthenticated}
                      displayCurrency={displayCurrency}
                    />
                  </li>
                ))}
              </ul>

              {nextPageHref && (
                <div className="border-mist mt-12 flex justify-center border-t pt-8">
                  <Link
                    href={nextPageHref}
                    className="bg-ink text-paper hover:bg-ink/90 rounded-xs px-6 py-2.5 text-body-sm font-medium"
                  >
                    Load 24 more
                  </Link>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </article>
  );
}

function EmptyResults({
  query,
  clearAllHref,
  hasFilters,
}: {
  query: string;
  clearAllHref: string;
  hasFilters: boolean;
}) {
  // Three distinct empty states:
  //   1. Query that returned nothing — "couldn't find X"
  //   2. No query but filters are applied — "nothing matches those filters"
  //   3. No query, no filters — the catalogue itself is empty (pre-seller-onboarding)
  if (query) {
    return (
      <section className="border-mist rounded-card border bg-paper px-8 py-16 text-center">
        <h3 className="font-serif text-h3 mb-3">This corner of the haat is quiet today.</h3>
        <p className="text-body text-stone mx-auto mb-6 max-w-md leading-relaxed">
          We couldn't find anything for &ldquo;{query}&rdquo; yet. Try a broader word, a category
          name, or loosen the filters.
        </p>
        <BrowseLinks clearAllHref={clearAllHref} showClear />
      </section>
    );
  }

  if (hasFilters) {
    return (
      <section className="border-mist rounded-card border bg-paper px-8 py-16 text-center">
        <h3 className="font-serif text-h3 mb-3">Nothing matches those filters.</h3>
        <p className="text-body text-stone mx-auto mb-6 max-w-md leading-relaxed">
          Loosen one or two, or clear them all to see what's there.
        </p>
        <BrowseLinks clearAllHref={clearAllHref} showClear />
      </section>
    );
  }

  return (
    <section className="border-mist rounded-card border bg-paper px-8 py-16 text-center">
      <h3 className="font-serif text-h3 mb-3">The haat is being prepared.</h3>
      <p className="text-body text-stone mx-auto mb-6 max-w-md leading-relaxed">
        The first wave of verified sellers is onboarding now — their pieces start landing soon. In
        the meantime, browse the categories or follow the journal so you're the first to see.
      </p>
      <BrowseLinks clearAllHref={clearAllHref} showClear={false} />
    </section>
  );
}

function BrowseLinks({ clearAllHref, showClear }: { clearAllHref: string; showClear: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-4 text-body-sm">
      {showClear && (
        <>
          <Link href={clearAllHref} className="text-ink underline underline-offset-4">
            Clear all filters
          </Link>
          <span className="text-stone/40" aria-hidden>
            ·
          </span>
        </>
      )}
      <Link
        href="/c/handwoven-textiles"
        className="text-stone hover:text-ink underline-offset-4 hover:underline"
      >
        Wander Handwoven Textiles
      </Link>
      <span className="text-stone/40" aria-hidden>
        ·
      </span>
      <Link
        href="/c/spice-flavour"
        className="text-stone hover:text-ink underline-offset-4 hover:underline"
      >
        Wander Spice &amp; Flavour
      </Link>
    </div>
  );
}
