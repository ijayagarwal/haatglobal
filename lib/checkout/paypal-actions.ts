"use server";

/**
 * PayPal server actions — Build Spec §15, Plan P4.C013.
 *
 * Two short server actions cover the PayPal Smart Button flow:
 *
 *   1. createPayPalOrder({ checkout, amountMinor, currency })
 *      Validates the address, opens a PayPal Order via the provider,
 *      returns the order id the Smart Button needs to render.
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
import { checkoutSchema } from "@/lib/checkout/schema";
import { type Currency, SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { getPaymentProvider } from "@/lib/integrations/payment";
import { PayPalProvider } from "@/lib/integrations/payment/paypal";
import { captureException } from "@/lib/observability/capture";

// ---------------------------------------------------------------------------
// createPayPalOrder
// ---------------------------------------------------------------------------

const createOrderInputSchema = z.object({
  checkout: checkoutSchema,
  amountMinor: z.number().int().min(1).max(1_000_000_000),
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
  try {
    const intent = await provider.createIntent({
      amountMinor: parsed.data.amountMinor,
      currency: parsed.data.currency,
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
      currency: parsed.data.currency,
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
