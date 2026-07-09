import { ProductCard, type ProductCardItem } from "@/components/buyer/product/ProductCard";
import type { Currency } from "@/lib/fx/types";

/**
 * <RelatedRow /> — section header + 4-up ProductCard row for the product
 * detail page's "More from this seller" + "You might also love" rails.
 *
 * Distinct from the category page's <ProductGrid /> in three ways:
 *   • no pagination / "Load more" link — these rows are a fixed glimpse,
 *     not a browse surface;
 *   • smaller heading (h2 instead of the full hero spec);
 *   • silent on empty — the parent decides whether to render. We never
 *     show an empty rail with a "nothing here yet" placeholder; if the
 *     seller has no other listings or no neighbours exist, the section
 *     simply doesn't appear.
 *
 * 4-col on desktop, 2-col on tablet, 1-col on mobile. Same breakpoint
 * cadence as the category grid so the visual rhythm carries from page
 * to page.
 */
export function RelatedRow({
  items,
  headline,
  caption,
  wishlistIds,
  isAuthenticated,
  displayCurrency = "INR",
}: {
  items: ProductCardItem[];
  headline: string;
  caption?: string;
  wishlistIds: Set<string>;
  isAuthenticated: boolean;
  /** Buyer's chosen currency — passed through to each ProductCard. */
  displayCurrency?: Currency;
}) {
  if (items.length === 0) return null;
  return (
    <section className="border-mist mt-16 border-t pt-10">
      <header className="mb-8 flex flex-col gap-1">
        <h2 className="font-serif text-h2 text-ink leading-tight">{headline}</h2>
        {caption && <p className="text-body text-stone">{caption}</p>}
      </header>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-6 sm:gap-y-6 lg:grid-cols-4">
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
    </section>
  );
}
