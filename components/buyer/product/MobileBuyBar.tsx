"use client";

/**
 * <MobileBuyBar /> — Design System v2 §09 B-02 mobile-only sticky CTA.
 *
 * On viewports below md, the right purchase column scrolls away as the
 * buyer reads down the description, photos, and trust block. The bar pins
 * the price + primary CTA to the bottom of the viewport so the purchase
 * is always one tap away.
 *
 * Visible only below md (`md:hidden`). When the product has variants we
 * don't try to render the picker down here — tapping the bar scrolls the
 * page back to <BuyActions /> so the buyer can pick a variant honestly.
 * Direct add only happens when the variant picker is satisfied (or the
 * product has no variants in the first place).
 *
 * Why fixed positioning rather than CSS sticky? sticky only pins inside a
 * scroll container; we want the bar to stay on screen regardless of the
 * page's overflow context. The page padding-bottom we add elsewhere
 * (`pb-24 md:pb-0`) keeps the description from being hidden by the bar.
 */

import { ShoppingBagOpen } from "@phosphor-icons/react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { addToCart } from "@/lib/cart/actions";
import { useCart } from "@/lib/cart/store";

export function MobileBuyBar({
  productId,
  sellerId,
  productTitle,
  productSlug,
  basePriceInr,
  primaryPhotoUrl,
  formattedPrice,
  hasVariants,
  soldOut = false,
  resaleLinkId,
}: {
  productId: string;
  sellerId: string;
  productTitle: string;
  productSlug: string;
  basePriceInr: number | null;
  primaryPhotoUrl: string | null;
  formattedPrice: string;
  hasVariants: boolean;
  /** No-variant product with ready stock at 0 — the bar disables. */
  soldOut?: boolean;
  /** Set on an ambassador's resale page: the line is priced at their price. */
  resaleLinkId?: string;
}) {
  const add = useCart((s) => s.add);
  const remove = useCart((s) => s.remove);

  function onBuy() {
    if (soldOut) return;
    if (hasVariants) {
      // Scroll up to the variant picker; the desktop column collapses to
      // single-column below md so the picker is just up the page.
      document
        .getElementById("buy-actions")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast("Pick a variant up the page.");
      return;
    }
    add({
      productId,
      sellerId,
      displayTitle: productTitle,
      displayPhotoUrl: primaryPhotoUrl ?? undefined,
      displayPriceInr: basePriceInr ?? undefined,
      displaySlug: productSlug,
      resaleLinkId,
    });
    void addToCart({ productId, quantity: 1 }).then((result) => {
      if (!result.ok) {
        remove(productId);
        toast.error(`"${productTitle}" is no longer available.`);
      }
    });
  }

  return (
    <section
      className="bg-paper border-mist fixed inset-x-0 bottom-0 z-40 border-t px-4 pt-3 pb-safe-bar md:hidden"
      aria-label="Quick purchase bar"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-caption text-stone truncate uppercase tracking-[1.5px]">
            {productTitle}
          </p>
          <p className="font-serif text-h4 text-ink leading-none">{formattedPrice}</p>
        </div>
        <Button variant="primary-ink" size="md" onClick={onBuy} disabled={soldOut}>
          <ShoppingBagOpen size={18} weight="light" />
          {soldOut ? "Sold out" : hasVariants ? "Pick a variant" : "Bring home"}
        </Button>
      </div>
    </section>
  );
}
