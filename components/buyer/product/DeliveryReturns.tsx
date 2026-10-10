import { ArrowsClockwise, Package, ShieldCheck } from "@phosphor-icons/react/dist/ssr";

/**
 * <DeliveryReturns /> — Design System v2 §09 B-02 trust block.
 *
 * Three small rows beneath the buy actions: delivery promise, returns
 * window, payment-held-in-escrow line. Each is a tiny icon + one-line
 * statement. No paragraphs; trust signals work when they're scannable.
 *
 * Honest copy at this stage:
 *   • Delivery — with `delivery`, the same estimate checkout quotes: ready
 *                stock is dispatched within 3 business days (sellers are
 *                reminded at 48h, escalated at 72h), made-to-order pieces
 *                take 2–4 weeks to make, then the rate card's transit days
 *                to the buyer's country. Without it, the generic line.
 *   • Returns — "30-day no-questions returns on most pieces." The full
 *                Keep-It-Refund / partial / full ladder is P4.C056-060.
 *   • Escrow — "Payment held until you confirm delivery." Real-mode
 *                escrow ships in P4.C016-020; the messaging is correct now
 *                because the mocked payment path already routes through the
 *                escrow_holds table the Phase-4 release job will use.
 *
 * If we have ship-to country codes on the product, render them as a small
 * dim line below the delivery row — so the buyer knows the seller serves
 * their country before they get to checkout.
 */
export type DeliveryEstimate = {
  madeToOrder: boolean;
  /** Transit business days to the buyer (rate card). */
  etaMin: number;
  etaMax: number;
  /** "the United States" style name for the buyer's destination. */
  countryName: string;
};

export function DeliveryReturns({
  shipToCountries,
  delivery = null,
}: {
  shipToCountries: string[] | null;
  delivery?: DeliveryEstimate | null;
}) {
  return (
    <ul className="border-mist bg-paper rounded-card mt-6 flex flex-col gap-3 border p-5 text-body-sm">
      <li className="flex items-start gap-3">
        <Package size={18} weight="light" className="text-ink mt-0.5 shrink-0" aria-hidden />
        <div>
          {delivery ? (
            <>
              <p className="text-ink">
                {delivery.madeToOrder
                  ? "Made for you after you order — usually 2–4 weeks before it ships."
                  : "Ready to ship — dispatched from India within 3 business days."}
              </p>
              <p className="text-caption text-stone mt-1">
                Then {delivery.etaMin}–{delivery.etaMax} business days to {delivery.countryName}.
              </p>
            </>
          ) : (
            <p className="text-ink">Ships from India in 2–4 weeks.</p>
          )}
          {shipToCountries && shipToCountries.length > 0 && (
            <p className="text-caption text-stone mt-1">
              Serves {formatCountries(shipToCountries)}.
            </p>
          )}
        </div>
      </li>
      <li className="flex items-start gap-3">
        <ArrowsClockwise
          size={18}
          weight="light"
          className="text-ink mt-0.5 shrink-0"
          aria-hidden
        />
        <p className="text-ink">30-day no-questions returns on most pieces.</p>
      </li>
      <li className="flex items-start gap-3">
        <ShieldCheck size={18} weight="light" className="text-ink mt-0.5 shrink-0" aria-hidden />
        <p className="text-ink">Payment held in escrow until you confirm delivery.</p>
      </li>
    </ul>
  );
}

function formatCountries(codes: string[]): string {
  const labels: Record<string, string> = {
    US: "the US",
    GB: "the UK",
    AE: "the UAE",
    CA: "Canada",
    AU: "Australia",
    SG: "Singapore",
    DE: "Germany",
    FR: "France",
  };
  const named = codes.map((c) => labels[c] ?? c);
  if (named.length === 1) return named[0];
  if (named.length === 2) return `${named[0]} and ${named[1]}`;
  return `${named.slice(0, -1).join(", ")}, and ${named[named.length - 1]}`;
}
