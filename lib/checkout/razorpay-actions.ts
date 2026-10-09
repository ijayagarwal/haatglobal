"use server";

/**
 * Razorpay server actions — Build Spec §15, Plan P4.C003.
 *
 * Three calls move a Razorpay payment from cart → order:
 *
 *   1. createRazorpayOrder({ checkout, lines, discountCode, currency })
 *      Validates the address form server-side (the client copy is the
 *      buyer's machine), prices the cart server-side, then opens a
 *      Razorpay Order for exactly that amount via the provider.
 *      Returns the order_id + the public key id the hosted Checkout
 *      widget needs to render. The client uses this to launch the modal.
 *
 *   2. verifyRazorpayPayment({ razorpay_order_id, razorpay_payment_id,
 *      razorpay_signature })
 *      The widget hands these three values back to the client on
 *      success. The client posts them straight to the server; we
 *      HMAC-verify the signature against KEY_SECRET. On match we
 *      return the order_id as the canonical paymentIntentId — that's
 *      what createOrder consumes (idempotent on it).
 *
 *   3. (handled elsewhere) createOrder + router.push(/orders/{N}).
 *      Same path the mock provider uses — Razorpay's only difference
 *      is HOW the intentId is produced, not what happens after.
 *
 * Why two server actions instead of one big mega-action: the Razorpay
 * widget closes between #1 and #2 and the client controls the gap. A
 * single action would have to keep the connection open across the
 * widget interaction, which would lock the worker for ~30s of user
 * thought time. Two short actions match Razorpay's intended flow.
 *
 * Auth: anonymous buyers can pay (escrow holds via email + order
 * number until they sign in, same as the mock flow).
 */

import { z } from "zod";
import { getProfile } from "@/lib/auth/session";
import { computeAuthoritativeTotal } from "@/lib/checkout/authoritative-total";
import { checkoutLinesSchema } from "@/lib/checkout/lines";
import { checkoutSchema } from "@/lib/checkout/schema";
import { env } from "@/lib/env";
import { type Currency, SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { getPaymentProvider } from "@/lib/integrations/payment";
import { RazorpayProvider } from "@/lib/integrations/payment/razorpay";
import { captureException } from "@/lib/observability/capture";

// ---------------------------------------------------------------------------
// createRazorpayOrder
// ---------------------------------------------------------------------------

// The amount is NOT an input. It used to be — taken from the browser and
// passed straight to Razorpay — so a tampered client could open a ₹1 order
// for a ₹50,000 cart. The server prices the lines (+ the discount code) the
// same way createOrder does, and that figure is what Razorpay is asked for.
const createOrderInputSchema = z.object({
  checkout: checkoutSchema,
  lines: checkoutLinesSchema,
  discountCode: z.string().trim().max(64).optional(),
  currency: z.enum(SUPPORTED_CURRENCIES),
});

export type CreateRazorpayOrderResult =
  | {
      ok: true;
      razorpayOrderId: string;
      razorpayKeyId: string;
      amountMinor: number;
      currency: Currency;
      buyerEmail: string;
      buyerPhone: string | null;
      buyerName: string;
    }
  | {
      ok: false;
      reason: "invalid_input" | "provider_misconfigured" | "provider_error";
      message: string;
    };

export async function createRazorpayOrder(input: unknown): Promise<CreateRazorpayOrderResult> {
  const parsed = createOrderInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid_input",
      message: parsed.error.issues[0]?.message ?? "Some checkout details look off.",
    };
  }

  // Guard: this action is only meaningful when Razorpay is the active
  // provider. The /checkout page conditional should already prevent
  // the call from firing under the mock, but defending in depth.
  const provider = getPaymentProvider("razorpay");
  if (!(provider instanceof RazorpayProvider)) {
    return {
      ok: false,
      reason: "provider_misconfigured",
      message: "Razorpay isn't the active payment provider.",
    };
  }
  const publicKeyId = env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  if (!publicKeyId) {
    return {
      ok: false,
      reason: "provider_misconfigured",
      message: "Razorpay public key is missing.",
    };
  }

  const profile = await getProfile();
  const authoritative = await computeAuthoritativeTotal({
    lines: parsed.data.lines,
    buyerCountry: parsed.data.checkout.shipTo.country,
    buyerCurrency: parsed.data.currency,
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
      razorpayOrderId: intent.intentId,
      razorpayKeyId: publicKeyId,
      amountMinor: intent.amountMinor,
      currency: authoritative.currency,
      buyerEmail: parsed.data.checkout.contact.email,
      buyerPhone: parsed.data.checkout.contact.phone || null,
      buyerName: parsed.data.checkout.shipTo.fullName,
    };
  } catch (err) {
    captureException(err, { tags: { area: "payment", action: "createRazorpayOrder" } });
    return {
      ok: false,
      reason: "provider_error",
      message: "Couldn't reach the payment provider. Try again in a moment.",
    };
  }
}

// ---------------------------------------------------------------------------
// verifyRazorpayPayment
// ---------------------------------------------------------------------------

const verifyInputSchema = z.object({
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().min(1),
  razorpaySignature: z.string().min(1),
});

export type VerifyRazorpayPaymentResult =
  | { ok: true; paymentIntentId: string }
  | {
      ok: false;
      reason: "invalid_input" | "provider_misconfigured" | "bad_signature";
      message: string;
    };

export async function verifyRazorpayPayment(input: unknown): Promise<VerifyRazorpayPaymentResult> {
  const parsed = verifyInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid_input",
      message: "Payment confirmation looked malformed.",
    };
  }

  const provider = getPaymentProvider("razorpay");
  if (!(provider instanceof RazorpayProvider)) {
    return {
      ok: false,
      reason: "provider_misconfigured",
      message: "Razorpay isn't the active payment provider.",
    };
  }

  const verified = provider.verifyCheckoutSignature({
    razorpayOrderId: parsed.data.razorpayOrderId,
    razorpayPaymentId: parsed.data.razorpayPaymentId,
    razorpaySignature: parsed.data.razorpaySignature,
  });
  if (!verified) {
    return {
      ok: false,
      reason: "bad_signature",
      message: "Couldn't confirm the payment. Reach out to support with the order ID.",
    };
  }

  // The order_id Razorpay assigns is our canonical paymentIntentId for
  // the rest of the pipeline (createOrder, webhook reconciliation,
  // refunds in P4.C056-060). Idempotency on this id means a webhook
  // retry + a duplicate client confirm both resolve to the same order
  // row in createOrder.
  return { ok: true, paymentIntentId: parsed.data.razorpayOrderId };
}
