import { ArrowsClockwise, Package, ShieldCheck } from "@phosphor-icons/react/dist/ssr";

/**
 * <DeliveryReturns /> — Design System v2 §09 B-02 trust block.
 *
 * Three small rows beneath the buy actions: delivery promise, returns
 * window, payment-held-in-escrow line. Each is a tiny icon + one-line
 * statement. No paragraphs; trust signals work when they're scannable.
 *
 * Honest copy at this stage:
 *   • Delivery — "Ships from India in 2–4 weeks." The real DDP /
 *                shipping ETA per buyer country lands with the landed-cost
 *                engine (P3.C031-040).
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
export function DeliveryReturns({ shipToCountries }: { shipToCountries: string[] | null }) {
  return (
    <ul className="border-mist bg-paper rounded-card mt-6 flex flex-col gap-3 border p-5 text-body-sm">
      <li className="flex items-start gap-3">
        <Package size={18} weight="light" className="text-ink mt-0.5 shrink-0" aria-hidden />
        <div>
          <p className="text-ink">Ships from India in 2–4 weeks.</p>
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
