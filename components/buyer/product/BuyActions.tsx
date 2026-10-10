"use client";

/**
 * <BuyActions /> — Design System v2 §09 B-02 primary purchase row.
 *
 * Two buttons stacked on mobile, side-by-side on sm+:
 *   • Primary  — "Bring this home". When the product has variants the
 *                button is disabled until a fully-resolved variant is
 *                selected; when the resolved variant is sold-out it
 *                renders "Sold out" instead.
 *   • Secondary — "Save for later" (placeholder; wishlist flow lands in
 *                P3.C026-030). For now it shows a toast explaining that
 *                wishlists are next — honest stub, no fake save.
 *
 * On click the client cart store is updated optimistically (snappy UX) AND
 * the server action `addToCart` runs in parallel. The server action validates
 * stock + mirrors the line into the signed-in buyer's server cart. On a
 * hard failure ("no longer available", "out of stock") the client add is
 * rolled back and the buyer sees a brand-voice toast.
 *
 * Why a client component? cart store is Zustand → client-only. The page
 * itself stays server-rendered; this slice opts in.
 */

import { ShoppingBagOpen } from "@phosphor-icons/react";
import { useState, useTransition } from "react";
import {
  resolveVariant,
  type VariantOption,
  VariantSelector,
} from "@/components/buyer/product/VariantSelector";
import { WishlistButton } from "@/components/buyer/wishlist/WishlistButton";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { gaEvent } from "@/lib/analytics/ga";
import { addToCart } from "@/lib/cart/actions";
import { useCart } from "@/lib/cart/store";

type Snapshot = {
  productId: string;
  sellerId: string;
  productTitle: string;
  productSlug: string;
  basePriceInr: number | null;
  primaryPhotoUrl: string | null;
};

export function BuyActions({
  snapshot,
  variants,
  initialSaved,
  isAuthenticated,
  productSoldOut = false,
  resaleLinkId,
}: {
  snapshot: Snapshot;
  variants: VariantOption[];
  initialSaved: boolean;
  isAuthenticated: boolean;
  /** No-variant product with ready stock at 0 — page computes server-side. */
  productSoldOut?: boolean;
  /** Set on an ambassador's resale page: the line is priced at their price
   *  (snapshot.basePriceInr already includes their margin, for the drawer). */
  resaleLinkId?: string;
}) {
  const add = useCart((s) => s.add);
  const remove = useCart((s) => s.remove);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();

  const hasVariants = variants.length > 0;
  const resolved = hasVariants ? resolveVariant(variants, selected) : null;
  const variantSoldOut = resolved !== null && (!resolved.available || resolved.stock <= 0);
  // Disabled while the variant picker isn't fully answered, the resolved
  // variant is unfulfillable, or the whole no-variant product is sold out.
  const buyDisabled = productSoldOut || (hasVariants && (resolved === null || variantSoldOut));

  const effectivePriceInr =
    snapshot.basePriceInr !== null && resolved?.priceDeltaInr
      ? snapshot.basePriceInr + resolved.priceDeltaInr
      : snapshot.basePriceInr;

  function onBuy() {
    if (buyDisabled) return;
    const variantId = resolved?.id;
    add({
      productId: snapshot.productId,
      sellerId: snapshot.sellerId,
      variantId,
      displayTitle: snapshot.productTitle,
      displayPhotoUrl: snapshot.primaryPhotoUrl ?? undefined,
      displayPriceInr: effectivePriceInr ?? undefined,
      displaySlug: snapshot.productSlug,
      displayVariantLabel: resolved?.label ?? undefined,
      resaleLinkId,
    });
    // GA4 add_to_cart — value in INR major units (the listing base).
    gaEvent("add_to_cart", {
      currency: "INR",
      value: effectivePriceInr != null ? effectivePriceInr / 100 : undefined,
      items: [
        {
          item_id: snapshot.productId,
          item_name: snapshot.productTitle,
          price: effectivePriceInr != null ? effectivePriceInr / 100 : undefined,
          quantity: 1,
        },
      ],
    });
    startTransition(async () => {
      const result = await addToCart({
        productId: snapshot.productId,
        variantId,
        quantity: 1,
      });
      if (!result.ok) {
        // Roll the optimistic line back so the cart count + drawer stay
        // honest. The drawer that auto-opened from `add()` will reflect
        // the rollback on its next render.
        remove(snapshot.productId, variantId);
        toast.error(messageForReason(result.reason, snapshot.productTitle));
      }
    });
  }

  const primaryLabel =
    productSoldOut || variantSoldOut
      ? "Sold out"
      : hasVariants && resolved === null
        ? "Pick a variant"
        : "Bring this home";

  return (
    <div className="flex flex-col gap-5">
      {hasVariants && (
        <VariantSelector variants={variants} selected={selected} onChange={setSelected} />
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button
          variant="primary-ink"
          size="lg"
          onClick={onBuy}
          disabled={buyDisabled || isPending}
          className="flex-1"
        >
          <ShoppingBagOpen size={20} weight="light" />
          {primaryLabel}
        </Button>
        <WishlistButton
          productId={snapshot.productId}
          productTitle={snapshot.productTitle}
          initialSaved={initialSaved}
          isAuthenticated={isAuthenticated}
          variant="inline"
        />
      </div>
    </div>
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
      return `Pick a variant before bringing "${title}" home.`;
    case "bulk_only":
      return `"${title}" sells in bulk only — request a quote instead.`;
  }
}
