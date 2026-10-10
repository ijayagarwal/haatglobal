"use client";

/**
 * <CartView /> — Spec §B-04 / P3.C041-C045.
 *
 * The /cart page is a server-rendered shell that mounts this client view.
 * State lives in the Zustand cart store; on every render we fan the lines
 * out to `loadCartView` (server action) which hydrates with live DB facts +
 * computes per-seller bundle landed cost in the buyer's currency.
 *
 * Stock revalidation: any line the server marks stale (product unpublished,
 * variant gone, out of stock) is removed from the client store on receipt
 * and the buyer gets a brand-voice toast per removal — honest UX rather
 * than silently dropping items.
 *
 * Reactivity: useEffect watches the items + country + currency. On change,
 * cancels the in-flight fetch (if any) via an AbortController-ish guard
 * (`ignore` boolean) and refetches. No debounce at MVP — typical carts at
 * this stage have 1–3 lines and the user-perceived latency is irrelevant.
 */

import { useEffect, useState } from "react";
import { CartBundle } from "@/components/buyer/cart/CartBundle";
import { CartSummary } from "@/components/buyer/cart/CartSummary";
import { MobileCartBar } from "@/components/buyer/cart/MobileCartBar";
import { toast } from "@/components/ui/Toaster";
import { checkoutLinesFrom } from "@/lib/cart/lines";
import { loadCartView } from "@/lib/cart/server-view";
import { useCart, useCartCount } from "@/lib/cart/store";
import type { CartView as CartViewType } from "@/lib/cart/view-types";
import type { Currency } from "@/lib/fx/types";

type Props = {
  buyerCountry: string;
  buyerCurrency: Currency;
};

export function CartView({ buyerCountry, buyerCurrency }: Props) {
  const items = useCart((s) => s.items);
  const count = useCartCount();
  const remove = useCart((s) => s.remove);

  const [view, setView] = useState<CartViewType | null>(null);
  const [loading, setLoading] = useState(true);

  // Re-hydrate on any store / preference change.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const lineInputs = checkoutLinesFrom(items);
    loadCartView({
      lines: lineInputs,
      buyerCountry,
      buyerCurrency,
    })
      .then((result) => {
        if (cancelled) return;
        setView(result);
        setLoading(false);
        // Drop stale lines + toast each. Per-key remove rather than batch
        // so the cart count animation in the nav fires per removal.
        for (const stale of result.stale) {
          const [productId, variantId] = stale.key.split(":");
          remove(productId, variantId || undefined);
          toast.info(
            stale.reason === "out_of_stock"
              ? `"${stale.title}" just sold out — removed from your cart.`
              : stale.reason === "unpublished"
                ? `"${stale.title}" is no longer available.`
                : stale.reason === "wholesale_only"
                  ? `"${stale.title}" is sold wholesale only — request a bulk quote on its page.`
                  : `One of your saved items isn't around anymore — removed.`,
          );
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLoading(false);
        toast.error("Couldn't load your cart right now. Try refreshing.");
      });
    return () => {
      cancelled = true;
    };
    // The Zustand items reference changes on every mutation, which is the
    // signal we want — leaving the dep array honest.
  }, [items, buyerCountry, buyerCurrency, remove]);

  if (count === 0) {
    return <EmptyCart />;
  }

  if (loading && !view) {
    return (
      <div className="border-mist bg-paper rounded-card border p-8 text-body text-stone">
        Loading your cart…
      </div>
    );
  }

  if (!view || view.bundles.length === 0) {
    return <EmptyCart />;
  }

  return (
    <>
      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_320px] md:gap-10">
        {/*
         * Bundles column — min-w-0 lets the grid track honour its
         * minmax(0,1fr) and prevents long content (seller names, prices,
         * variant labels) from forcing the column wider than the
         * viewport. Without it the column adopts min-width:auto and
         * stretches to its widest descendant.
         */}
        <div className="flex min-w-0 flex-col gap-6">
          {view.bundles.map((bundle) => (
            <CartBundle key={bundle.sellerId} bundle={bundle} currency={view.currency} />
          ))}
        </div>
        {/* CartSummary is the desktop right column. Hidden under md so the
            MobileCartBar (rendered below, fixed-positioned) becomes the
            single primary CTA — avoids the desktop summary stacking below
            the bundles and pushing the bar's "Checkout" off-screen. */}
        <div className="hidden md:block">
          <CartSummary view={view} />
        </div>
      </div>
      <MobileCartBar view={view} />
    </>
  );
}

function EmptyCart() {
  return (
    <section className="border-mist bg-paper rounded-card border px-8 py-16 text-center">
      <h2 className="font-serif text-h2 mb-3">Your cart is waiting to be filled.</h2>
      <p className="text-body text-stone mx-auto mb-6 max-w-md leading-relaxed">
        Every piece on haat is made in India, by hand, and sent with shipping + duties already in
        the price.
      </p>
      <a href="/" className="text-ink text-body-sm underline underline-offset-4">
        Wander the haat
      </a>
    </section>
  );
}
