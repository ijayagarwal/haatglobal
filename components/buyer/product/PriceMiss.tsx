import { PriceBlock } from "@/components/brand/PriceBlock";
import type { LandedCostMiss } from "@/lib/pricing/landed-cost";

/**
 * <PriceMiss /> — fallback when the landed-cost engine can't estimate a
 * delivered total (missing weight/HS code, unsupported corridor).
 *
 * The list price still renders exactly as the card showed it, with the
 * shipping-from line; only the delivered-total estimate is missing. A
 * small italic note carries the reason in plain English so the buyer
 * understands why this listing doesn't have the estimate today.
 *
 * Honest UX: we never hide a half-quote behind a fake total.
 */
export function PriceMiss({
  formattedListPrice,
  shippingFrom,
  miss,
}: {
  /** List price, pre-formatted in the buyer's currency (matches the card). */
  formattedListPrice: string;
  /** The ₹250 shipping floor, pre-formatted in the buyer's currency. */
  shippingFrom: string;
  miss: LandedCostMiss;
}) {
  return (
    <div className="flex flex-col gap-2">
      <PriceBlock formattedPrice={formattedListPrice} size="lg" pill="duties" />
      <p className="text-body-sm text-stone max-w-md">
        Shipping at haat starts from {shippingFrom}.
      </p>
      <p className="text-caption text-stone max-w-md italic">{miss.message}</p>
    </div>
  );
}
