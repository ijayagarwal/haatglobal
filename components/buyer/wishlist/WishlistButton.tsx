"use client";

/**
 * <WishlistButton /> — the heart on a product card or detail page.
 *
 * Two visual variants:
 *   • inline   — text + icon, used inside <BuyActions /> beside "Bring
 *                this home". Reads "Save" / "Saved".
 *   • overlay  — small icon-only button positioned in the top-end of a
 *                ProductCard photo. No label — the heart fill carries it.
 *
 * For authed buyers, clicking toggles the wishlist item via the
 * `toggleWishlistItem` server action and updates an optimistic local state
 * so the icon never feels janky. On server failure the click is rolled
 * back and a brand-voice toast surfaces the reason.
 *
 * For anonymous buyers, the click triggers a sign-in prompt toast with a
 * link to /login?next=<current path>. We don't write anything client-side
 * because the wishlist is deliberately authed-only (no localStorage cache
 * — unlike the cart).
 */

import { Heart } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "@/components/ui/Toaster";
import { toggleWishlistItem } from "@/lib/wishlist/actions";

type Variant = "inline" | "overlay";

export function WishlistButton({
  productId,
  productTitle,
  initialSaved,
  isAuthenticated,
  variant = "inline",
}: {
  productId: string;
  productTitle: string;
  initialSaved: boolean;
  isAuthenticated: boolean;
  variant?: Variant;
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [isPending, startTransition] = useTransition();
  const pathname = usePathname();

  // Keep in sync if the server-rendered initial flips (e.g. after navigation
  // from /account/wishlist back to a product page).
  useEffect(() => {
    setSaved(initialSaved);
  }, [initialSaved]);

  function onClick() {
    if (!isAuthenticated) {
      const loginHref = `/login?next=${encodeURIComponent(pathname)}`;
      toast.info(
        <span>
          Sign in to save pieces.{" "}
          <Link href={loginHref} className="underline underline-offset-4">
            Sign in
          </Link>
        </span>,
      );
      return;
    }

    const next = !saved;
    setSaved(next); // optimistic

    startTransition(async () => {
      const result = await toggleWishlistItem({ productId });
      if (!result.ok) {
        // Roll the optimistic flip back.
        setSaved(!next);
        toast.error(messageForReason(result.reason, productTitle));
        return;
      }
      // Server may settle on a different outcome than we predicted (e.g.
      // the row was already gone). Trust the server.
      setSaved(result.saved);
      toast.success(
        result.saved ? `Saved "${productTitle}".` : `Removed "${productTitle}" from your saved.`,
      );
    });
  }

  if (variant === "overlay") {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onClick();
        }}
        disabled={isPending}
        aria-pressed={saved}
        aria-label={
          saved ? `Remove "${productTitle}" from your saved` : `Save "${productTitle}" for later`
        }
        className="bg-paper/85 hover:bg-paper text-ink absolute end-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-pill backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
      >
        <Heart size={18} weight={saved ? "fill" : "light"} aria-hidden />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isPending}
      aria-pressed={saved}
      className="border-ink text-ink hover:bg-bone-d inline-flex items-center gap-2 rounded-button border px-5 h-14 text-body-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
    >
      <Heart size={20} weight={saved ? "fill" : "light"} aria-hidden />
      {saved ? "Saved" : "Save"}
    </button>
  );
}

function messageForReason(
  reason: "unauthenticated" | "invalid" | "unavailable" | "error",
  title: string,
): string {
  switch (reason) {
    case "unauthenticated":
      return "Sign in to save pieces.";
    case "invalid":
      return `Couldn't save "${title}" — something looked off. Try again.`;
    case "unavailable":
      return `"${title}" is no longer available.`;
    case "error":
      return "Couldn't save right now. Try again in a moment.";
  }
}
