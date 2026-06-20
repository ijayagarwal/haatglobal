import Link from "next/link";
import { ProductCard, type ProductCardItem } from "@/components/buyer/product/ProductCard";
import type { Currency } from "@/lib/fx/types";

/**
 * <ProductGrid /> — Design System v2 §09 B-03 editorial product grid.
 *
 * 3-column on desktop, 2-column on tablet, 1-column on mobile. Not
 * Amazon-dense; the brand spec calls for editorial breathing room
 * (24 per page is the cap rather than the visual goal).
 *
 * Pagination uses a "Load 24 more" link that navigates to `?page=N+1`
 * (server-side render). No client-side infinite scroll — keeps SEO,
 * back button, and accessibility all clean for the same code path.
 *
 * The empty state takes the brand voice ("This corner of the haat is
 * quiet today.") per Design System §12.
 */

type Empty = {
  headline: string;
  body: string;
  clearAllHref: string;
};

export function ProductGrid({
  items,
  nextPageHref,
  empty,
  wishlistIds,
  isAuthenticated,
  displayCurrency = "INR",
}: {
  items: ProductCardItem[];
  nextPageHref: string | null;
  empty: Empty | null;
  wishlistIds: Set<string>;
  isAuthenticated: boolean;
  /** Buyer's chosen currency — passed through to each ProductCard. */
  displayCurrency?: Currency;
}) {
  if (empty) {
    return (
      <section className="border-mist rounded-card border bg-paper px-8 py-16 text-center">
        <h3 className="font-serif text-h3 mb-3">{empty.headline}</h3>
        <p className="text-body text-stone mx-auto mb-6 max-w-md leading-relaxed">{empty.body}</p>
        <Link
          href={empty.clearAllHref}
          className="text-ink text-body-sm underline underline-offset-4"
        >
          Clear all filters
        </Link>
      </section>
    );
  }

  return (
    <section>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-3">
        {items.map((item) => (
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
    </section>
  );
}
