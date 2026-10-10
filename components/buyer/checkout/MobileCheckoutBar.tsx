"use client";

/**
 * <MobileCheckoutBar /> — sticky bottom CTA on /checkout below md.
 *
 * Mirrors <MobileCartBar /> and <MobileBuyBar /> so the buyer's primary
 * action ("Pay $X") is always one tap away. The desktop right-column
 * CheckoutSummary stays where it is — this bar takes its place on
 * phones so the form doesn't push the CTA off-screen.
 *
 * Renders an honest summary line above the button: total + DDP /
 * duties-may-apply chip, matching the desktop summary's wording.
 *
 * Pay button mirrors CheckoutSummary's:
 *   • disabled when the cart is empty (matches payDisabled in parent),
 *   • shows "Updating…" while the payment + order transaction runs,
 *   • dispatches the same onPay handler so a single submit path serves
 *     both surfaces.
 */

import { Button } from "@/components/ui/Button";
import type { CartView } from "@/lib/cart/view-types";
import { formatCurrency } from "@/lib/i18n/format";

export function MobileCheckoutBar({
  view,
  loading,
  onPay,
  payDisabled,
  discountMinor = 0,
}: {
  view: CartView | null;
  loading: boolean;
  onPay: () => void;
  payDisabled: boolean;
  /** Applied discount. The bar must quote the same payable figure as the
   *  desktop summary — it used to show the pre-discount total. */
  discountMinor?: number;
}) {
  // Empty cart → no bar. The empty-state surface on /checkout already
  // carries its own "back to browsing" link, and a sticky "Pay $0"
  // would be a lie.
  if (!view || view.bundles.length === 0) return null;
  const fmt = (n: number) => formatCurrency(n, view.currency, { fromMinor: true });
  const payableMinor = Math.max(0, view.totalMinor - discountMinor);

  return (
    <section
      className="bg-paper border-mist fixed inset-x-0 bottom-0 z-40 border-t px-4 pt-3 pb-safe-bar md:hidden"
      aria-label="Order total + pay"
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-caption text-stone uppercase tracking-[1.5px]">
          {view.allDdp ? "Shipping & duties included" : "Duties may apply at delivery"}
        </p>
        <p className="font-serif text-h4 text-ink tabular-nums">{fmt(payableMinor)}</p>
      </div>
      <Button
        variant="primary-ink"
        size="md"
        className="w-full"
        onClick={onPay}
        disabled={payDisabled || loading}
      >
        {loading ? "Updating…" : `Pay ${fmt(payableMinor)}`}
      </Button>
    </section>
  );
}
