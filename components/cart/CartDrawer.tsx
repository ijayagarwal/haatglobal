"use client";

/**
 * <CartDrawer /> — Design System v2 §B-04 / §13 cart slide-over.
 *
 * Slides in from the end (right in LTR) when an item is added, or when the
 * buyer taps the nav cart icon. Lives mounted in the storefront layout so
 * it can react to add events from any page on the surface.
 *
 * Contents render from the Zustand store's *display snapshot* — title,
 * photo, price, slug captured at add-time. That snapshot is denormalised
 * by design: the drawer is a *confirmation* surface; the canonical /cart
 * page (P3.C041) re-reads from the DB for live price + stock.
 *
 * Footer:
 *   • Continue shopping → closes the drawer (no navigation).
 *   • View cart       → /cart (full review surface).
 *   • Checkout        → /checkout (Phase 3 P3.C046). Disabled when empty.
 *
 * Accessibility: Radix Dialog under the hood, so focus trap + ESC close +
 * inert background all come for free.
 */

import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/Sheet";
import { type CartItem, useCart } from "@/lib/cart/store";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import type { Currency } from "@/lib/fx/types";
import { formatCurrency } from "@/lib/i18n/format";
import { formatShippingFrom } from "@/lib/pricing/display-price";

export function CartDrawer({
  currency = "INR",
  shippingFromInrMinor,
}: {
  currency?: Currency;
  /** First-500 g shipping to the buyer's destination, from the rate card. */
  shippingFromInrMinor: number;
}) {
  const drawerOpen = useCart((s) => s.drawerOpen);
  const closeDrawer = useCart((s) => s.closeDrawer);
  const items = useCart((s) => s.items);

  // displayPriceInr is paise (snapshot of products.basePriceInr). Convert to
  // the buyer's currency at the static FX snapshot — the same path ProductCard
  // uses — so the mini-cart matches the prices shown across the storefront,
  // not raw INR. fromMinor divides by 100.
  const fx = staticFxSnapshot();
  const totalInrMinor = items.reduce((sum, i) => sum + (i.displayPriceInr ?? 0) * i.quantity, 0);
  const totalFormatted = formatCurrency(convertInrMinor(totalInrMinor, currency, fx), currency, {
    fromMinor: true,
  });
  const itemCount = items.reduce((n, i) => n + i.quantity, 0);

  return (
    <Sheet open={drawerOpen} onOpenChange={(open) => (open ? null : closeDrawer())}>
      <SheetContent side="end">
        <SheetHeader>
          <SheetTitle>
            {itemCount === 0
              ? "Your cart"
              : `In your cart · ${itemCount} ${itemCount === 1 ? "piece" : "pieces"}`}
          </SheetTitle>
        </SheetHeader>

        <SheetBody>
          {items.length === 0 ? (
            <p className="text-body text-stone py-6 leading-relaxed">
              Your cart is waiting to be filled. Wander the categories — shipping starts from{" "}
              {formatShippingFrom(currency, shippingFromInrMinor)}, and you'll see the full
              delivered total before you pay.
            </p>
          ) : (
            <ul className="flex flex-col gap-5">
              {items.map((item) => (
                <li
                  key={`${item.productId}-${item.variantId ?? "default"}`}
                  className="border-mist flex gap-4 border-b pb-5 last:border-b-0 last:pb-0"
                >
                  <CartLineThumb item={item} />
                  <div className="min-w-0 flex-1">
                    <p className="font-serif text-body text-ink leading-snug">
                      {item.displaySlug ? (
                        <Link
                          href={`/products/${item.displaySlug}`}
                          className="hover:text-madder underline-offset-4 hover:underline"
                          onClick={closeDrawer}
                        >
                          {item.displayTitle ?? "Item"}
                        </Link>
                      ) : (
                        (item.displayTitle ?? "Item")
                      )}
                    </p>
                    {item.displayVariantLabel && (
                      <p className="text-caption text-stone mt-0.5">{item.displayVariantLabel}</p>
                    )}
                    <p className="text-body-sm text-stone mt-2">
                      {item.quantity} ×{" "}
                      {item.displayPriceInr !== undefined
                        ? formatCurrency(
                            convertInrMinor(item.displayPriceInr, currency, fx),
                            currency,
                            { fromMinor: true },
                          )
                        : "—"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SheetBody>

        {items.length > 0 && (
          <SheetFooter>
            <div className="text-body-sm text-stone mb-3 flex items-baseline justify-between">
              <span>Subtotal</span>
              <span className="text-ink font-serif text-h4">{totalFormatted}</span>
            </div>
            <p className="text-caption text-stone mb-3">
              Shipping + duties calculated at checkout.
            </p>
            <Button asChild variant="primary-ink" size="lg" className="w-full">
              <Link href="/checkout" onClick={closeDrawer}>
                Checkout · {totalFormatted}
              </Link>
            </Button>
            <Button asChild variant="secondary" size="md" className="w-full">
              <Link href="/cart" onClick={closeDrawer}>
                View cart
              </Link>
            </Button>
            <SheetClose asChild>
              <button
                type="button"
                className="text-caption text-stone hover:text-ink mt-1 self-center underline-offset-4 hover:underline"
              >
                Continue shopping
              </button>
            </SheetClose>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}

function CartLineThumb({ item }: { item: CartItem }) {
  if (!item.displayPhotoUrl) {
    return <div className="border-mist bg-bone-d aspect-[4/5] w-16 shrink-0 rounded-xs border" />;
  }
  return (
    <div className="border-mist bg-paper relative aspect-[4/5] w-16 shrink-0 overflow-hidden rounded-xs border">
      <Image src={item.displayPhotoUrl} alt="" fill sizes="64px" className="object-cover" />
    </div>
  );
}
