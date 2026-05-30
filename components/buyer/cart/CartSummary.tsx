"use client";

/**
 * Right-column summary on /cart (desktop) — aggregated subtotal,
 * shipping, duty, tax, total across all per-seller bundles, plus the
 * "Checkout · {total}" CTA and a "Continue shopping" link.
 *
 * Sticky on md+ so it stays in view while the buyer scrolls a long list.
 * On mobile this becomes a stack of summary rows followed by a fixed
 * bottom CTA bar (CartMobileBar).
 */

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import type { CartView } from "@/lib/cart/view-types";
import { formatCurrency } from "@/lib/i18n/format";

export function CartSummary({ view }: { view: CartView }) {
  const fmt = (n: number) => formatCurrency(n, view.currency, { fromMinor: true });
  const someBundleQuoted = view.bundles.some((b) => b.cost !== null);

  return (
    <aside className="md:sticky md:top-6 md:self-start">
      <div className="border-mist bg-paper rounded-card border p-6">
        <h2 className="font-serif text-h3 mb-4">Summary</h2>

        <dl className="text-body-sm flex flex-col gap-2">
          <Row label="Items" value={fmt(view.subtotalMinor)} />
          <Row label="Shipping" value={fmt(view.shippingMinor)} />
          {view.dutyMinor > 0 && <Row label="Import duty" value={fmt(view.dutyMinor)} />}
          {view.taxMinor > 0 && <Row label="Destination tax" value={fmt(view.taxMinor)} />}
          <Row
            emphasis
            label={<span className="font-serif text-ink">Total</span>}
            value={<span className="font-serif text-ink text-h4">{fmt(view.totalMinor)}</span>}
          />
        </dl>

        {someBundleQuoted ? (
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
        ) : (
          <p className="text-caption text-stone mt-4 italic">
            We can't quote landed cost for your destination on these sellers yet.
          </p>
        )}

        <Button asChild variant="primary-ink" size="lg" className="mt-5 w-full">
          <Link href="/checkout">Checkout · {fmt(view.totalMinor)}</Link>
        </Button>

        <Link
          href="/"
          className="text-stone hover:text-ink text-caption mt-3 block text-center underline-offset-4 hover:underline"
        >
          Continue shopping
        </Link>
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
