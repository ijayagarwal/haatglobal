import { CaretDown } from "@phosphor-icons/react/dist/ssr";
import { PriceBlock } from "@/components/brand/PriceBlock";
import { formatCurrency } from "@/lib/i18n/format";
import type { LandedCost } from "@/lib/pricing/landed-cost";

/**
 * <PriceWithBreakdown /> — Design System v2 §09 B-02 / Build Spec §8.2.
 *
 * The bold number is the LIST price — the exact same number the product
 * card showed, so the price never changes between browse and detail. A
 * quiet line under it says shipping at haat starts from ₹250 (converted
 * to the buyer's currency), and the native <details> drawer estimates the
 * full delivered total — item, shipping, duty, tax — with the Total as
 * the last line. The delivered total is charged at checkout, itemised
 * the same way.
 *
 * Native <details>/<summary> for accessibility: full keyboard support,
 * screen reader announces "expanded/collapsed", zero client JS, prerenders
 * cleanly in SSR. Chevron rotates on open via the CSS sibling selector.
 */
export function PriceWithBreakdown({
  quote,
  formattedListPrice,
  shippingFrom,
}: {
  quote: LandedCost;
  /** List price, pre-formatted in the buyer's currency (matches the card). */
  formattedListPrice: string;
  /** The ₹250 shipping floor, pre-formatted in the buyer's currency. */
  shippingFrom: string;
}) {
  const formattedTotal = formatCurrency(quote.totalMinor, quote.currency, { fromMinor: true });

  return (
    <div className="flex flex-col gap-2">
      <PriceBlock formattedPrice={formattedListPrice} size="lg" pill="none" />

      <p className="text-body-sm text-stone max-w-md">
        Shipping at haat starts from {shippingFrom}.{" "}
        {quote.ddp
          ? "Duties and taxes are settled at checkout — no surprises at delivery."
          : "Duties may apply at delivery."}
      </p>

      <details className="group mt-2 max-w-md">
        <summary className="text-stone hover:text-ink inline-flex cursor-pointer items-center gap-1.5 text-body-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder list-none">
          <span className="underline-offset-4 group-hover:underline">
            Estimate your delivered total
          </span>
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
            <span className="text-ink tabular-nums">{formattedTotal}</span>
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
