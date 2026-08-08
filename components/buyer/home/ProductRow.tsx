import { RowCta } from "@/components/buyer/home/RowCta";
import { ProductCard, type ProductCardItem } from "@/components/buyer/product/ProductCard";
import type { Currency } from "@/lib/fx/types";

/**
 * <ProductRow /> — homepage editorial row of ProductCards (Spec §B-01).
 *
 * One component, two configurations:
 *   • GI Treasures        — top 4 GI-certified by ERS, 4-up grid.
 *   • Just Landed         — latest 8 published, 4-up grid (wraps to 2 rows
 *                           on desktop, 2 rows of 4 on tablet, single
 *                           column on mobile).
 *
 * Silent on empty — when there's nothing to show, the section disappears
 * rather than rendering placeholder copy.
 */
export function ProductRow({
  items,
  kicker,
  headline,
  caption,
  ctaHref,
  ctaLabel,
  wishlistIds,
  isAuthenticated,
  columns = 4,
  priorityCount = 0,
  displayCurrency = "INR",
}: {
  items: ProductCardItem[];
  kicker: string;
  headline: string;
  caption?: string;
  ctaHref?: string;
  ctaLabel?: string;
  wishlistIds: Set<string>;
  isAuthenticated: boolean;
  columns?: 3 | 4;
  /**
   * P6.C024 — number of leading cards to mark `priority` (above
   * the fold). Default 0 → lazy load all. Set to `columns` on a
   * row that is the first product row on the page.
   */
  priorityCount?: number;
  /** Buyer's chosen currency — passed through to each ProductCard. */
  displayCurrency?: Currency;
}) {
  if (items.length === 0) return null;

  const gridClass =
    columns === 3
      ? "grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-6 sm:gap-y-6 lg:grid-cols-3"
      : "grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-6 sm:gap-y-6 lg:grid-cols-4";

  return (
    <section className="mx-auto max-w-[1280px] px-6 py-16 md:px-8 md:py-20">
      <header className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-label text-stone mb-3 uppercase tracking-[2px]">{kicker}</p>
          <h2 className="font-serif text-h2 text-ink leading-tight">{headline}</h2>
          {caption && <p className="text-body text-stone mt-2 max-w-prose">{caption}</p>}
        </div>
        {/* Desktop CTA. This was a plain underlined text link, which read as
            body copy sitting next to body copy — no affordance, so it wasn't
            being taken as an action. Same bordered button as the mobile one,
            sized to its label so it doesn't compete with the headline. */}
        {ctaHref && ctaLabel && (
          <RowCta
            href={ctaHref}
            label={ctaLabel}
            variant="inline"
            className="hidden md:inline-flex"
          />
        )}
      </header>

      <ul className={gridClass}>
        {items.map((item, i) => (
          <li key={item.id}>
            <ProductCard
              item={item}
              initialSaved={wishlistIds.has(item.id)}
              isAuthenticated={isAuthenticated}
              priority={i < priorityCount}
              displayCurrency={displayCurrency}
            />
          </li>
        ))}
      </ul>

      {/*
       * Mobile CTA. The header link above is md:inline-only — it sits beside
       * the headline, where there's no room on a phone — so without this a
       * mobile visitor had no way out of the row at all ("Browse everything"
       * was simply invisible below md). Full-width tap target after the
       * grid, which is also where the thumb already is once you've scrolled
       * the row.
       */}
      {ctaHref && ctaLabel && <RowCta href={ctaHref} label={ctaLabel} className="mt-8 md:hidden" />}
    </section>
  );
}
