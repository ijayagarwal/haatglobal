"use client";

/**
 * <MobileBuyBar /> — Design System v2 §09 B-02 mobile-only sticky CTA.
 *
 * On viewports below md, the right purchase column scrolls away as the
 * buyer reads down the description, photos, and trust block. The bar
 * pins the price + primary CTA to the bottom of the viewport so "Bring
 * this home" is always one tap away.
 *
 * Visible only below md (`md:hidden`). Uses the same add-to-cart hook as
 * the in-flow <BuyActions />, so tapping here and tapping there both
 * accrue to the same cart line.
 *
 * Why fixed positioning rather than CSS sticky? sticky only pins inside a
 * scroll container; we want the bar to stay on screen regardless of the
 * page's overflow context. The page padding-bottom we add elsewhere
 * (`pb-24 md:pb-0`) keeps the description from being hidden by the bar.
 */

import { ShoppingBagOpen } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { useCart } from "@/lib/cart/store";

export function MobileBuyBar({
  productId,
  sellerId,
  productTitle,
  formattedPrice,
}: {
  productId: string;
  sellerId: string;
  productTitle: string;
  formattedPrice: string;
}) {
  const add = useCart((s) => s.add);
  function onBuy() {
    add({ productId, sellerId });
    toast.success(`"${productTitle}" added to your cart.`);
  }
  return (
    <section
      className="bg-paper border-mist fixed inset-x-0 bottom-0 z-40 border-t px-4 py-3 md:hidden"
      aria-label="Quick purchase bar"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-caption text-stone truncate uppercase tracking-[1.5px]">
            {productTitle}
          </p>
          <p className="font-serif text-h4 text-ink leading-none">{formattedPrice}</p>
        </div>
        <Button variant="primary-ink" size="md" onClick={onBuy}>
          <ShoppingBagOpen size={18} weight="light" />
          Bring home
        </Button>
      </div>
    </section>
  );
}
