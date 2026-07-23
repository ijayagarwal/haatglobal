"use client";

/**
 * "Move to cart" on /account/wishlist. Adds the line to the cart store
 * (auto-opens the cart drawer) and runs the addToCart server action in
 * parallel. We leave the wishlist row in place — the buyer can move and
 * still keep it saved. Aligns with the "Save for later" intent.
 *
 * For products with variants we don't add anything from this surface —
 * we route to the product page so the buyer can pick a variant honestly.
 */

import { ShoppingBagOpen } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "@/components/ui/Toaster";
import { addToCart } from "@/lib/cart/actions";
import { useCart } from "@/lib/cart/store";

export function WishlistMoveToCart({
  productId,
  sellerId,
  productTitle,
  productSlug,
  basePriceInr,
  primaryPhotoUrl,
}: {
  productId: string;
  sellerId: string;
  productTitle: string;
  productSlug: string;
  basePriceInr: number | null;
  primaryPhotoUrl: string | null;
}) {
  const add = useCart((s) => s.add);
  const remove = useCart((s) => s.remove);
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function onClick() {
    add({
      productId,
      sellerId,
      displayTitle: productTitle,
      displayPhotoUrl: primaryPhotoUrl ?? undefined,
      displayPriceInr: basePriceInr ?? undefined,
      displaySlug: productSlug,
    });
    startTransition(async () => {
      const result = await addToCart({ productId, quantity: 1 });
      if (result.ok) return;
      remove(productId);
      if (result.reason === "needs_variant") {
        toast.info(`"${productTitle}" has options to pick — choosing on the product page.`);
        router.push(`/products/${productSlug}`);
        return;
      }
      if (result.reason === "bulk_only") {
        toast.info(`"${productTitle}" sells in bulk — request a quote on its page.`);
        router.push(`/products/${productSlug}`);
        return;
      }
      toast.error(messageForReason(result.reason, productTitle));
    });
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isPending}
      className="bg-ink text-paper hover:bg-ink/90 inline-flex items-center gap-1.5 rounded-xs px-3 py-1.5 text-body-sm font-medium disabled:opacity-60"
    >
      <ShoppingBagOpen size={16} weight="light" aria-hidden />
      Move to cart
    </button>
  );
}

function messageForReason(
  reason: "invalid" | "unavailable" | "out_of_stock" | "needs_variant" | "bulk_only",
  title: string,
): string {
  switch (reason) {
    case "invalid":
      return `Couldn't move "${title}" — something looked off.`;
    case "unavailable":
      return `"${title}" is no longer available.`;
    case "out_of_stock":
      return `"${title}" just sold out.`;
    case "needs_variant":
      return `Pick a variant for "${title}" on its page.`;
    case "bulk_only":
      return `"${title}" sells in bulk only — request a quote.`;
  }
}
