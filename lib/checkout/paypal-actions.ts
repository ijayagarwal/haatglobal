"use server";

/**
 * PayPal server actions — Build Spec §15, Plan P4.C013.
 *
 * Two short server actions cover the PayPal Smart Button flow:
 *
 *   1. createPayPalOrder({ checkout, lines, discountCode, currency })
 *      Validates the address, prices the cart server-side, opens a PayPal
 *      Order for exactly that amount, and returns the order id the Smart
 *      Button needs to render.
 *
 *   2. capturePayPalOrder({ orderId })
 *      Fires after the buyer approves inside PayPal's modal. Server
 *      captures the order (the actual money movement), returns the
 *      order id as the canonical paymentIntentId that createOrder
 *      consumes. Idempotency on this id means a duplicate capture
 *      (rare PayPal retry) lands in the same haat order row.
 *
 *   (createOrder runs on the client after capture succeeds — same
 *    path the Razorpay + Stripe + mock flows use.)
 */

import { z } from "zod";
import { getProfile } from "@/lib/auth/session";
import { computeAuthoritativeTotal } from "@/lib/checkout/authoritative-total";
import { checkoutLinesSchema } from "@/lib/checkout/lines";
import { paypalSettlementCurrency } from "@/lib/checkout/paypal-currency";
import { checkoutSchema } from "@/lib/checkout/schema";
import { type Currency, SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { getPaymentProvider } from "@/lib/integrations/payment";
import { PayPalProvider } from "@/lib/integrations/payment/paypal";
import { captureException } from "@/lib/observability/capture";

// ---------------------------------------------------------------------------
// createPayPalOrder
// ---------------------------------------------------------------------------

// No amount input — see razorpay-actions.ts. The server prices the lines.
const createOrderInputSchema = z.object({
  checkout: checkoutSchema,
  lines: checkoutLinesSchema,
  discountCode: z.string().trim().max(64).optional(),
  currency: z.enum(SUPPORTED_CURRENCIES),
});

export type CreatePayPalOrderResult =
  | { ok: true; orderId: string; amountMinor: number; currency: Currency }
  | {
      ok: false;
      reason: "invalid_input" | "provider_misconfigured" | "provider_error";
      message: string;
    };

export async function createPayPalOrder(input: unknown): Promise<CreatePayPalOrderResult> {
  const parsed = createOrderInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid_input",
      message: parsed.error.issues[0]?.message ?? "Some checkout details look off.",
    };
  }
  const provider = getPaymentProvider("paypal");
  if (!(provider instanceof PayPalProvider)) {
    return {
      ok: false,
      reason: "provider_misconfigured",
      message: "PayPal isn't the active payment provider.",
    };
  }
  const profile = await getProfile();
  const authoritative = await computeAuthoritativeTotal({
    lines: parsed.data.lines,
    buyerCountry: parsed.data.checkout.shipTo.country,
    // Same rule as the client: PayPal cannot settle INR (abroad) or AED.
    buyerCurrency: paypalSettlementCurrency(parsed.data.currency),
    discountCode: parsed.data.discountCode ?? null,
    userId: profile?.id ?? null,
  });
  if (!authoritative.ok) {
    return { ok: false, reason: "invalid_input", message: authoritative.message };
  }
  if (authoritative.totalMinor < 1) {
    return {
      ok: false,
      reason: "invalid_input",
      message: "This order comes to nothing payable. Check your basket.",
    };
  }

  try {
    const intent = await provider.createIntent({
      amountMinor: authoritative.totalMinor,
      currency: authoritative.currency,
      statementDescriptor: "HAAT",
      metadata: {
        buyer_email: parsed.data.checkout.contact.email,
        ship_to_country: parsed.data.checkout.shipTo.country,
      },
    });
    return {
      ok: true,
      orderId: intent.intentId,
      amountMinor: intent.amountMinor,
      currency: authoritative.currency,
    };
  } catch (err) {
    captureException(err, { tags: { area: "payment", action: "createPayPalOrder" } });
    return {
      ok: false,
      reason: "provider_error",
      message: "Couldn't reach PayPal. Try again in a moment.",
    };
  }
}

// ---------------------------------------------------------------------------
// capturePayPalOrder
// ---------------------------------------------------------------------------

const captureInputSchema = z.object({
  orderId: z.string().min(1),
});

export type CapturePayPalOrderResult =
  | { ok: true; paymentIntentId: string; captureId: string }
  | {
      ok: false;
      reason: "invalid_input" | "provider_misconfigured" | "capture_failed";
      message: string;
    };

export async function capturePayPalOrder(input: unknown): Promise<CapturePayPalOrderResult> {
  const parsed = captureInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid_input",
      message: "Payment confirmation looked malformed.",
    };
  }
  const provider = getPaymentProvider("paypal");
  if (!(provider instanceof PayPalProvider)) {
    return {
      ok: false,
      reason: "provider_misconfigured",
      message: "PayPal isn't the active payment provider.",
    };
  }
  try {
    const result = await provider.captureOrder(parsed.data.orderId);
    return { ok: true, paymentIntentId: result.orderId, captureId: result.captureId };
  } catch (err) {
    captureException(err, { tags: { area: "payment", action: "capturePayPalOrder" } });
    return {
      ok: false,
      reason: "capture_failed",
      message: "PayPal couldn't capture the payment. The amount wasn't charged.",
    };
  }
}
