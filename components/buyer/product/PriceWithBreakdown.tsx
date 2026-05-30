import { CaretDown } from "@phosphor-icons/react/dist/ssr";
import { PriceBlock } from "@/components/brand/PriceBlock";
import { formatCurrency } from "@/lib/i18n/format";
import type { LandedCost } from "@/lib/pricing/landed-cost";

/**
 * <PriceWithBreakdown /> — Design System v2 §09 B-02 / Build Spec §8.2.
 *
 * Renders the buyer-facing landed cost + the expandable breakdown drawer.
 * Native <details>/<summary> for accessibility: full keyboard support,
 * screen reader announces "expanded/collapsed", zero client JS, prerenders
 * cleanly in SSR. Chevron rotates on open via the CSS sibling selector.
 *
 * The PriceBlock above the chevron is haat's "one bold number" — final
 * landed total in the buyer's currency. The drawer below itemises subtotal
 * + shipping + duty + tax + total so the buyer can verify there's no
 * surprise — the whole brand promise made concrete.
 *
 * Composition lives here (not in PriceBlock) because PriceBlock is a brand
 * atom: presentational only, no opinions about totals. This is the
 * orchestrated buyer-facing surface.
 */
export function PriceWithBreakdown({ quote }: { quote: LandedCost }) {
  const formatted = formatCurrency(quote.totalMinor, quote.currency, { fromMinor: true });

  return (
    <div className="flex flex-col gap-2">
      <PriceBlock formattedPrice={formatted} size="lg" inclusive={quote.ddp} />

      <details className="group mt-2 max-w-md">
        <summary className="text-stone hover:text-ink inline-flex cursor-pointer items-center gap-1.5 text-body-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder list-none">
          <span className="underline-offset-4 group-hover:underline">Show itemised total</span>
          <CaretDown
            size={12}
            weight="bold"
            aria-hidden
            className="transition-transform duration-200 group-open:rotate-180"
          />
        </summary>
        <ul className="border-mist bg-paper rounded-card mt-3 flex flex-col gap-2 border p-4 text-body-sm">
          {quote.breakdown.map((line) => (
            <li key={line.label} className="flex items-baseline justify-between gap-4">
              <span className="text-stone">{line.label}</span>
              <span className="text-ink tabular-nums">
                {formatCurrency(line.amountMinor, quote.currency, { fromMinor: true })}
              </span>
            </li>
          ))}
          <li className="border-mist mt-2 flex items-baseline justify-between gap-4 border-t pt-3 font-serif">
            <span className="text-ink">Total</span>
            <span className="text-ink tabular-nums">{formatted}</span>
          </li>
          {quote.notes.length > 0 && (
            <li className="text-caption text-stone mt-2 flex flex-col gap-1">
              {quote.notes.map((n) => (
                <span key={n}>{n}</span>
              ))}
            </li>
          )}
        </ul>
      </details>
    </div>
  );
}
