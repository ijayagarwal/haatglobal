"use client";

/**
 * <QuickAddButton /> — one-tap add rendered as a plus icon overlaid on the
 * ProductCard photo (bottom end corner, mirroring the wishlist heart at the
 * top).
 *
 * The card can't know whether a product needs a variant choice, so the
 * server action is the gate:
 *   • ok            → mirror the line into the client cart store (opens the
 *                     drawer) + fire GA add_to_cart.
 *   • needs_variant → the product has options to pick; route the buyer to
 *                     the product page rather than guessing a variant.
 *   • unavailable / out_of_stock → brand-voice toast, no cart change.
 *
 * Unlike <BuyActions /> on the product page (which knows the resolved
 * variant and adds optimistically), this validates first because it's
 * adding "blind" from a grid — we never want a card tap to drop a
 * variant-required product into the cart with no variant.
 */

import { Plus } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "@/components/ui/Toaster";
import { gaEvent } from "@/lib/analytics/ga";
import { addToCart } from "@/lib/cart/actions";
import { useCart } from "@/lib/cart/store";

export function QuickAddButton({
  productId,
  slug,
  title,
  photoUrl,
  /** Paise (products.basePriceInr). Snapshotted into the cart store for the
   *  mini-cart total; the /cart + /checkout pages re-read live price. */
  priceInr,
}: {
  productId: string;
  slug: string;
  title: string;
  photoUrl: string | null;
  priceInr: number | null;
}) {
  const add = useCart((s) => s.add);
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function onClick(e: React.MouseEvent) {
    // The button floats inside the image tile next to the product Link —
    // never let a tap bubble into a navigation.
    e.preventDefault();
    e.stopPropagation();
    startTransition(async () => {
      const result = await addToCart({ productId, quantity: 1 });
      if (!result.ok) {
        if (result.reason === "needs_variant") {
          toast.info(`Choose your options for "${title}".`);
          router.push(`/products/${slug}`);
          return;
        }
        if (result.reason === "bulk_only") {
          toast.info(`"${title}" sells in bulk — request a quote.`);
          router.push(`/products/${slug}`);
          return;
        }
        toast.error(messageForReason(result.reason, title));
        return;
      }
      add({
        productId,
        displayTitle: title,
        displayPhotoUrl: photoUrl ?? undefined,
        displayPriceInr: priceInr ?? undefined,
        displaySlug: slug,
      });
      gaEvent("add_to_cart", {
        currency: "INR",
        value: priceInr != null ? priceInr / 100 : undefined,
        items: [
          {
            item_id: productId,
            item_name: title,
            price: priceInr != null ? priceInr / 100 : undefined,
            quantity: 1,
          },
        ],
      });
    });
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isPending}
      aria-label={`Add "${title}" to your bag`}
      className="bg-paper/85 text-ink hover:bg-ink hover:text-paper absolute end-2 bottom-2 inline-flex h-11 w-11 items-center justify-center rounded-pill backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder disabled:opacity-60"
    >
      <Plus size={20} weight="bold" aria-hidden />
    </button>
  );
}

function messageForReason(
  reason: "invalid" | "unavailable" | "out_of_stock" | "needs_variant" | "bulk_only",
  title: string,
): string {
  switch (reason) {
    case "invalid":
      return `Couldn't add "${title}" — something looked off. Try again.`;
    case "unavailable":
      return `"${title}" is no longer available.`;
    case "out_of_stock":
      return `"${title}" just sold out. We'll show you when it's back.`;
    case "needs_variant":
      return `Pick a variant before adding "${title}".`;
    case "bulk_only":
      return `"${title}" sells in bulk only — request a quote.`;
  }
}
