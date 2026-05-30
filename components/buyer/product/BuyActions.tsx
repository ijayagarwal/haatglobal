"use client";

/**
 * <BuyActions /> — Design System v2 §09 B-02 primary purchase row.
 *
 * Two buttons stacked on mobile, side-by-side on sm+:
 *   • Primary  — "Bring this home" (verb-first, brand voice). Adds the
 *                product to the Zustand cart store; toasts the brand-voice
 *                confirmation; pulses the nav cart badge.
 *   • Secondary — "Save for later" (placeholder; wishlist flow lands in
 *                P3.C026-030). For now it shows a toast explaining that
 *                wishlists are next — honest stub, no fake save.
 *
 * Variant + quantity stepper (Spec §B-02) land in P3.C011-015. Until then,
 * "Bring this home" adds quantity 1, no variant. The cart store already
 * keys lines by (productId, variantId?), so layering variants in later is
 * additive — existing carts won't collide.
 *
 * Why a client component? cart store is Zustand → client-only. The page
 * itself stays server-rendered; this slice opts in.
 */

import { Heart, ShoppingBagOpen } from "@phosphor-icons/react";
import { useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { useCart } from "@/lib/cart/store";

export function BuyActions({
  productId,
  sellerId,
  productTitle,
}: {
  productId: string;
  sellerId: string;
  productTitle: string;
}) {
  const add = useCart((s) => s.add);
  const [isPending, startTransition] = useTransition();

  function onBuy() {
    startTransition(() => {
      add({ productId, sellerId });
      toast.success(`"${productTitle}" added to your cart.`);
    });
  }

  function onSave() {
    toast("Wishlist arrives soon — for now, hold the link.");
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Button
        variant="primary-ink"
        size="lg"
        onClick={onBuy}
        disabled={isPending}
        className="flex-1"
      >
        <ShoppingBagOpen size={20} weight="light" />
        Bring this home
      </Button>
      <Button
        variant="secondary"
        size="lg"
        onClick={onSave}
        aria-label={`Save ${productTitle} for later`}
      >
        <Heart size={20} weight="light" />
        Save
      </Button>
    </div>
  );
}
