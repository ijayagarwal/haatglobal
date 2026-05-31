"use client";

/**
 * <MobileCartBar /> — sticky bottom CTA on /cart below the md breakpoint.
 *
 * Mirrors the product page's <MobileBuyBar /> so buyers on phones have a
 * single, ergonomic surface to act on: running total on the left, primary
 * Checkout CTA on the right. The desktop right-column summary stays where
 * it is — this bar only renders under md and is pinned to the viewport's
 * bottom with safe-area-inset compensation so the home indicator on iOS
 * can't intercept the tap.
 *
 * Renders nothing when the cart has no bundles (the empty state on /cart
 * already carries its own CTA, and a sticky "Checkout · $0" would lie).
 *
 * The CTA echoes CartSummary's desktop label format ("Checkout · {total}")
 * so the two surfaces stay verbally consistent — same words, same price,
 * same destination.
 */

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import type { CartView } from "@/lib/cart/view-types";
import { formatCurrency } from "@/lib/i18n/format";

export function MobileCartBar({ view }: { view: CartView | null }) {
  if (!view || view.bundles.length === 0) return null;
  const fmt = (n: number) => formatCurrency(n, view.currency, { fromMinor: true });
  const itemCount = view.bundles.reduce((n, b) => n + b.lines.reduce((m, l) => m + l.qty, 0), 0);

  return (
    <section
      className="bg-paper border-mist fixed inset-x-0 bottom-0 z-40 border-t px-4 pt-3 pb-safe-bar md:hidden"
      aria-label="Cart total + checkout"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-caption text-stone uppercase tracking-[1.5px]">
            {itemCount} {itemCount === 1 ? "piece" : "pieces"} · {view.bundles.length}{" "}
            {view.bundles.length === 1 ? "seller" : "sellers"}
          </p>
          <p className="font-serif text-h4 text-ink leading-none tabular-nums">
            {fmt(view.totalMinor)}
          </p>
        </div>
        <Button asChild variant="primary-ink" size="md">
          <Link href="/checkout">Checkout</Link>
        </Button>
      </div>
    </section>
  );
}
