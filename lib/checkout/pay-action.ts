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
 * tracked at P3.C041 BACKLOG.
 */

import { z } from "zod";
import { cardSchema } from "@/lib/checkout/card-schema";
import { checkoutSchema } from "@/lib/checkout/schema";
import { type Currency, SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { getPaymentProvider } from "@/lib/integrations/payment";
import { captureException } from "@/lib/observability/capture";

const inputSchema = z.object({
  checkout: checkoutSchema,
  amountMinor: z.number().int().min(1).max(1_000_000_000),
  currency: z.enum(SUPPORTED_CURRENCIES),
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
  const { amountMinor, currency, card, wallet } = parsed.data;

  if (!card && !wallet) {
    return {
      ok: false,
      reason: "method_missing",
      message: "Pick a card or wallet before paying.",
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
