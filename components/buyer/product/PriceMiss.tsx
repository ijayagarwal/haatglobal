import { PriceBlock } from "@/components/brand/PriceBlock";
import { formatCurrency } from "@/lib/i18n/format";
import type { LandedCostMiss } from "@/lib/pricing/landed-cost";

/**
 * <PriceMiss /> — fallback when the landed-cost engine can't quote.
 *
 * Renders the seller's INR list price unchanged with the amber "Duties may
 * apply at delivery" pill. A small italic note carries the reason in plain
 * English so the buyer understands why this listing doesn't have the
 * landed-cost promise on it today (e.g. seller hasn't filled in weight,
 * destination isn't one of our DDP corridors).
 *
 * Honest UX: we never hide a half-quote behind a fake total. The "no
 * surprises" promise either holds or visibly doesn't.
 */
export function PriceMiss({
  basePriceInrMinor,
  miss,
}: {
  basePriceInrMinor: number | null;
  miss: LandedCostMiss;
}) {
  const formatted =
    basePriceInrMinor !== null
      ? formatCurrency(basePriceInrMinor, "INR", { fromMinor: true, hideDecimals: true })
      : "—";
  return (
    <div className="flex flex-col gap-2">
      <PriceBlock formattedPrice={formatted} size="lg" inclusive={false} />
      <p className="text-caption text-stone max-w-md italic">{miss.message}</p>
    </div>
  );
}
