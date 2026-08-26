"use server";

/**
 * Checkout payment action — Build Spec §8.2 / Plan P3.C054.
 *
 * One round-trip wraps Stripe-style createIntent + confirmIntent so the
 * client doesn't have to coordinate the lifecycle itself. The mock
 * provider's behaviour rules + ~600-1800ms total latency match the spec's
 * <3s p95 target.
 *
 * What persists today: nothing. The intent ID we return is logged
 * server-side and surfaced to the client so the order-creation server
 * action in P3.C057 can wire `orders.payment_intent_id` to it
 * end-to-end. Until then, success/decline drives the UI only.
 *
 * Validation:
 *   • checkout fields → checkoutSchema (already validated client-side,
 *     re-validated here because the client is the buyer's machine).
 *   • card fields → cardSchema (Luhn lives in the mock provider so
 *     test-card overrides bypass it cleanly).
 *
 * Authentication: not required. Anonymous buyers can pay (escrow holds
 * to email + order_number until they sign in). Login-cart-merge already
 * tracked at P3.C041 BACKLOG. The signed-in profile is read only to resolve
 * per-user discount eligibility, never to gate the call.
 *
 * The buyer never states the price. See lib/checkout/authoritative-total.ts.
 */

import { z } from "zod";
import { getProfile } from "@/lib/auth/session";
import { computeAuthoritativeTotal } from "@/lib/checkout/authoritative-total";
import { cardSchema } from "@/lib/checkout/card-schema";
import { checkoutSchema } from "@/lib/checkout/schema";
import { type Currency, SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { getPaymentProvider } from "@/lib/integrations/payment";
import { captureException } from "@/lib/observability/capture";

const inputSchema = z.object({
  checkout: checkoutSchema,
  currency: z.enum(SUPPORTED_CURRENCIES),
  /**
   * What is in the cart — NOT what it costs. The amount used to arrive here
   * as `amountMinor` straight from the browser and was charged as given,
   * while createOrder separately recomputed the real total and recorded that.
   * Nothing compared them, so a tampered client could pay one rupee for an
   * order booked at full price. The server now derives the figure from these
   * lines and ignores any price the client offers.
   */
  lines: z
    .array(
      z.object({
        productId: z.string().uuid(),
        variantId: z.string().uuid().nullish(),
        qty: z.number().int().min(1).max(999),
      }),
    )
    .min(1, "There's nothing to pay for."),
  /** The code only. Its worth is recomputed server-side. */
  discountCode: z.string().trim().max(64).optional(),
  card: cardSchema.optional(),
  wallet: z.enum(["apple_pay", "google_pay", "paypal"]).optional(),
});

export type PayResult =
  | {
      ok: true;
      intentId: string;
      chargedMinor: number;
      currency: Currency;
    }
  | {
      ok: false;
      reason: "invalid_input" | "payment_failed" | "provider_error" | "method_missing";
      message: string;
    };

export async function payCheckout(input: unknown): Promise<PayResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid_input",
      message: parsed.error.issues[0]?.message ?? "Some checkout details look off.",
    };
  }
  const { currency, card, wallet } = parsed.data;

  if (!card && !wallet) {
    return {
      ok: false,
      reason: "method_missing",
      message: "Pick a card or wallet before paying.",
    };
  }

  // Price the cart on the server. This is the only figure that gets charged.
  const profile = await getProfile();
  const authoritative = await computeAuthoritativeTotal({
    lines: parsed.data.lines.map((l) => ({
      productId: l.productId,
      variantId: l.variantId ?? undefined,
      qty: l.qty,
    })),
    buyerCountry: parsed.data.checkout.shipTo.country,
    buyerCurrency: currency,
    discountCode: parsed.data.discountCode ?? null,
    userId: profile?.id ?? null,
  });
  if (!authoritative.ok) {
    return { ok: false, reason: "invalid_input", message: authoritative.message };
  }
  const amountMinor = authoritative.totalMinor;
  if (amountMinor < 1) {
    return {
      ok: false,
      reason: "invalid_input",
      message: "This order comes to nothing payable. Check your basket.",
    };
  }

  try {
    const provider = getPaymentProvider();
    const intent = await provider.createIntent({
      amountMinor,
      currency,
      statementDescriptor: "HAAT",
    });
    const result = await provider.confirmIntent({
      intentId: intent.intentId,
      clientSecret: intent.clientSecret,
      method: card
        ? {
            kind: "card",
            cardNumber: card.cardNumber,
            expMonth: card.expMonth,
            expYear: card.expYear,
            cvc: card.cvc,
            holderName: card.holderName,
            postalCode: card.postalCode,
          }
        : { kind: "wallet", wallet: wallet ?? "apple_pay" },
    });

    if (result.status === "succeeded") {
      // P3.C057 will pick this intentId up + create the orders/order_items
      // /shipments/escrow_holds row in one transaction.
      return {
        ok: true,
        intentId: result.intentId,
        chargedMinor: amountMinor,
        currency,
      };
    }
    if (result.status === "failed") {
      return {
        ok: false,
        reason: "payment_failed",
        message: result.message,
      };
    }
    // requires_action — 3DS redirect. The real flow opens the URL in a
    // modal / new tab; the mock doesn't emit this today but the shape
    // exists so the surface is ready.
    return {
      ok: false,
      reason: "provider_error",
      message: "Your bank wants an extra confirmation — try again or pick another card.",
    };
  } catch (err) {
    captureException(err, {
      tags: { area: "payment", action: "payCheckout" },
      extra: { amountMinor, currency },
    });
    return {
      ok: false,
      reason: "provider_error",
      message: "Couldn't reach the payment provider. Try again in a moment.",
    };
  }
}
