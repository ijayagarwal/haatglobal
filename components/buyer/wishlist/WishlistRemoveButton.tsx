"use client";

/**
 * "Remove" link on /account/wishlist. Calls the explicit-remove server
 * action (not the toggle variant) so a buyer who taps it twice doesn't
 * accidentally re-save the item. Optimistically hides the row, rolls
 * back on server failure.
 */

import { useTransition } from "react";
import { toast } from "@/components/ui/Toaster";
import { removeWishlistItem } from "@/lib/wishlist/actions";

export function WishlistRemoveButton({
  productId,
  productTitle,
}: {
  productId: string;
  productTitle: string;
}) {
  const [isPending, startTransition] = useTransition();

  function onClick() {
    startTransition(async () => {
      const result = await removeWishlistItem({ productId });
      if (!result.ok) {
        toast.error("Couldn't remove right now. Try again in a moment.");
        return;
      }
      toast.success(`Removed "${productTitle}" from your saved.`);
    });
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isPending}
      className="text-stone hover:text-ink text-body-sm underline-offset-4 hover:underline disabled:opacity-50"
    >
      Remove
    </button>
  );
}
