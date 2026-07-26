import Link from "next/link";
import { Pagination } from "@/components/buyer/category/Pagination";
import { ProductCard, type ProductCardItem } from "@/components/buyer/product/ProductCard";
import type { Currency } from "@/lib/fx/types";

/**
 * <ProductGrid /> — Design System v2 §09 B-03 editorial product grid.
 *
 * 3-column on desktop, 2-column on tablet, 1-column on mobile. Not
 * Amazon-dense; the brand spec calls for editorial breathing room
 * (24 per page is the cap rather than the visual goal).
 *
 * Paging is numbered (<Pagination />) and navigates to `?page=N`, rendered
 * server-side. No client-side infinite scroll — SEO, back button, and
 * accessibility all stay clean on one code path.
 *
 * The empty state takes the brand voice ("This corner of the haat is
 * quiet today.") per Design System §12.
 */

type Empty = {
  headline: string;
  body: string;
  clearAllHref: string;
};

/** Paging state, omitted by surfaces that render a single fixed page. */
type GridPagination = {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  /** Build the URL for a page number — each surface keeps its own query shape. */
  hrefForPage: (page: number) => string;
};

export function ProductGrid({
  items,
  pagination,
  empty,
  wishlistIds,
  isAuthenticated,
  displayCurrency = "INR",
}: {
  items: ProductCardItem[];
  pagination?: GridPagination;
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
      <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-6 sm:gap-y-6 lg:grid-cols-3">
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

      {pagination && (
        <Pagination
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          hrefForPage={pagination.hrefForPage}
        />
      )}
    </section>
  );
}
