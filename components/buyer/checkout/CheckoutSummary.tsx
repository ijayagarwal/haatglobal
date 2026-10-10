"use client";

/**
 * Sticky right-column summary on /checkout (Spec §B-04).
 *
 * Mirrors CartSummary in shape but with three differences:
 *   • The CTA reads "Pay {total}" (the buyer is now committing to pay,
 *     not just review) — wired to the parent's submit handler.
 *   • Compact per-line preview at the top so the buyer sees what they're
 *     paying for without scrolling back to /cart.
 *   • Empty-state degrades to "Your cart is empty — back to browsing" so
 *     a buyer who lands on /checkout without items has a clear next step.
 */

import Image from "next/image";
import Link from "next/link";
import {
  type AppliedDiscount,
  DiscountCodeField,
} from "@/components/buyer/checkout/DiscountCodeField";
import { Button } from "@/components/ui/Button";
import type { CartView } from "@/lib/cart/view-types";
import { formatCurrency } from "@/lib/i18n/format";

export function CheckoutSummary({
  view,
  loading,
  onPay,
  payDisabled,
  discount,
  onDiscountChange,
}: {
  view: CartView | null;
  loading: boolean;
  onPay: () => void;
  payDisabled: boolean;
  /** Preview only — createOrder re-resolves the code server-side. */
  discount: AppliedDiscount | null;
  onDiscountChange: (discount: AppliedDiscount | null) => void;
}) {
  if (!view || view.bundles.length === 0) {
    return (
      <aside className="md:sticky md:top-6 md:self-start">
        <div className="border-mist bg-paper rounded-card border p-6">
          <h2 className="font-serif text-h3 mb-3">Your cart is empty.</h2>
          <p className="text-body-sm text-stone mb-4">Add a piece before checking out.</p>
          <Link href="/" className="text-ink text-body-sm underline underline-offset-4">
            Wander the haat
          </Link>
        </div>
      </aside>
    );
  }

  const fmt = (n: number) => formatCurrency(n, view.currency, { fromMinor: true });
  const itemCount = view.bundles.reduce((n, b) => n + b.lines.reduce((m, l) => m + l.qty, 0), 0);
  // The discount comes off the subtotal, so it comes off the total too — but
  // never below zero, and shipping/duty/tax stay whole (we owe those onward).
  const payableMinor = Math.max(0, view.totalMinor - (discount?.amountMinor ?? 0));

  return (
    <aside className="md:sticky md:top-6 md:self-start">
      <div className="border-mist bg-paper rounded-card border p-6">
        <header className="border-mist mb-4 border-b pb-3">
          <h2 className="font-serif text-h3">Order summary</h2>
          <p className="text-caption text-stone mt-1">
            {itemCount} {itemCount === 1 ? "piece" : "pieces"} across {view.bundles.length}{" "}
            {view.bundles.length === 1 ? "seller" : "sellers"}
          </p>
        </header>

        <ul className="mb-5 flex flex-col gap-3">
          {view.bundles.flatMap((b) =>
            b.lines.map((l) => (
              <li key={l.key} className="flex items-center gap-3">
                <div className="border-mist bg-bone-d relative aspect-[4/5] w-12 shrink-0 overflow-hidden rounded-xs border">
                  {l.primaryPhotoUrl ? (
                    <Image
                      src={l.primaryPhotoUrl}
                      alt=""
                      fill
                      sizes="48px"
                      className="object-cover"
                    />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-body-sm text-ink truncate font-serif leading-tight">
                    {l.titleEn}
                  </p>
                  <p className="text-caption text-stone">
                    {l.qty} × {fmt(Math.round(l.subtotalMinor / l.qty))}
                  </p>
                  {l.resellerName && (
                    <p className="text-caption text-sage truncate">Picked by {l.resellerName}</p>
                  )}
                </div>
                <p className="text-body-sm text-ink tabular-nums">{fmt(l.subtotalMinor)}</p>
              </li>
            )),
          )}
        </ul>

        <dl className="border-mist text-body-sm flex flex-col gap-2 border-t pt-4">
          <Row label="Items" value={fmt(view.subtotalMinor)} />
          {discount && (
            <Row
              label={<span className="text-sage">Discount · {discount.code}</span>}
              value={<span className="text-sage">−{fmt(discount.amountMinor)}</span>}
            />
          )}
          <Row label="Shipping" value={fmt(view.shippingMinor)} />
          {view.dutyMinor > 0 && <Row label="Import duty" value={fmt(view.dutyMinor)} />}
          {view.taxMinor > 0 && <Row label="Destination tax" value={fmt(view.taxMinor)} />}
          <Row
            emphasis
            label={<span className="font-serif text-ink">Total</span>}
            value={<span className="font-serif text-ink text-h4">{fmt(payableMinor)}</span>}
          />
        </dl>

        <DiscountCodeField
          subtotalMinor={view.subtotalMinor}
          currency={view.currency}
          applied={discount}
          onApplied={onDiscountChange}
          formatMoney={fmt}
        />

        <p
          className={
            view.allDdp
              ? "bg-sage-l text-sage mt-4 inline-flex items-center gap-1 rounded-pill px-3 py-1 text-[11px] font-semibold tracking-[0.5px]"
              : "bg-amber-l text-amber mt-4 inline-flex items-center gap-1 rounded-pill px-3 py-1 text-[11px] font-semibold tracking-[0.5px]"
          }
        >
          {view.allDdp
            ? "✓ Shipping & duties included — no surprises at delivery"
            : "Some bundles: duties may apply at delivery"}
        </p>

        <Button
          variant="primary-ink"
          size="lg"
          className="mt-5 w-full"
          onClick={onPay}
          disabled={payDisabled || loading}
        >
          {loading ? "Updating…" : `Pay ${fmt(payableMinor)}`}
        </Button>

        <p className="text-caption text-stone mt-3 text-center">
          Your money is safe — held by haat and released to the maker only after you confirm
          delivery.
        </p>
      </div>
    </aside>
  );
}

function Row({
  label,
  value,
  emphasis,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  emphasis?: boolean;
}) {
  return (
    <div
      className={
        emphasis
          ? "border-mist mt-1 flex items-baseline justify-between border-t pt-3"
          : "flex items-baseline justify-between"
      }
    >
      <dt className="text-stone">{label}</dt>
      <dd className="text-ink tabular-nums">{value}</dd>
    </div>
  );
}
