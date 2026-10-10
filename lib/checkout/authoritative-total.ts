import "server-only";

/**
 * The amount a buyer is actually charged, computed on the server.
 *
 * This exists because the checkout flow is two calls — pay, then create the
 * order — and each one has to arrive at the same number independently without
 * either trusting the browser for it.
 *
 * The bug it closes: payCheckout used to take `amountMinor` straight from the
 * client and charge it, while createOrder separately recomputed the true total
 * from the cart. Nothing compared the two. A tampered client could pay one
 * rupee and then create an order recorded at full price and marked paid — the
 * goods ship, the money doesn't. The order side was already careful ("the
 * client tells us WHICH code, never how much it's worth"); the payment side
 * simply wasn't asked.
 *
 * Both callers now derive the figure from the same inputs — cart lines,
 * destination, currency, discount code — and none of those is a price.
 */

import { loadCartView } from "@/lib/cart/server-view";
import type { Currency } from "@/lib/i18n/config";
import { resolveDiscountForCart } from "@/lib/offers/queries";

export type AuthoritativeTotal =
  | {
      ok: true;
      /** What to charge, in minor units, discount already applied. */
      totalMinor: number;
      currency: Currency;
      subtotalMinor: number;
      discountMinor: number;
    }
  | {
      ok: false;
      reason: "cart_empty" | "cart_unavailable";
      message: string;
    };

export async function computeAuthoritativeTotal(input: {
  lines: Array<{
    productId: string;
    variantId?: string | undefined;
    qty: number;
    resaleLinkId?: string | undefined;
  }>;
  buyerCountry: string;
  buyerCurrency: Currency;
  discountCode?: string | null;
  userId?: string | null;
}): Promise<AuthoritativeTotal> {
  const view = await loadCartView({
    lines: input.lines,
    buyerCountry: input.buyerCountry,
    buyerCurrency: input.buyerCurrency,
  });

  if (view.bundles.length === 0) {
    return { ok: false, reason: "cart_empty", message: "There's nothing to pay for." };
  }
  if (view.bundles.some((b) => b.cost === null)) {
    return {
      ok: false,
      reason: "cart_unavailable",
      message: "One or more sellers in your cart can't ship to this destination right now.",
    };
  }

  // The code only, never the amount — the same rule createOrder applies. An
  // invalid code drops silently to no discount rather than failing the
  // payment, which matches what the order path does with it.
  const discount = input.discountCode
    ? await resolveDiscountForCart({
        code: input.discountCode,
        subtotalMinor: view.subtotalMinor,
        currency: view.currency,
        userId: input.userId ?? null,
      }).then((r) => (r.ok ? r.discount : null))
    : null;

  const discountMinor = discount?.amountMinor ?? 0;

  return {
    ok: true,
    // Clamp at zero. A discount worth more than the cart must never produce a
    // negative charge, which some PSPs read as a refund.
    totalMinor: Math.max(0, view.totalMinor - discountMinor),
    currency: view.currency,
    subtotalMinor: view.subtotalMinor,
    discountMinor,
  };
}
