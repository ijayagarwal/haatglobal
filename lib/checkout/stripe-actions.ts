"use server";

/**
 * Stripe server actions — Build Spec §15, Plan P4.C008.
 *
 * Stripe's flow needs less server-side glue than Razorpay because
 * confirmation lives inside Stripe Elements (`stripe.confirmPayment()`
 * on the client). The single server action is:
 *
 *   createStripeIntent({ checkout, amountMinor, currency })
 *     Validates the address form server-side, then opens a Stripe
 *     PaymentIntent. Returns the intent id + clientSecret + the
 *     publishable key. The client uses (publishableKey, clientSecret)
 *     to mount the Payment Element + call confirmPayment.
 *
 *   (No verify step — the Payment Element verifies inside Stripe's
 *    own infra, and the webhook is the durable event-of-record.)
 *
 *   (No order-creation step here either — once stripe.confirmPayment
 *    resolves with the succeeded PaymentIntent on the client, the
 *    client calls the same createOrder server action the mock /
 *    razorpay paths use. createOrder is idempotent on intentId so
 *    the webhook arriving later doesn't double-book.)
 */

import { z } from "zod";
import { checkoutSchema } from "@/lib/checkout/schema";
import { env } from "@/lib/env";
import { type Currency, SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { getPaymentProvider } from "@/lib/integrations/payment";
import { StripeProvider } from "@/lib/integrations/payment/stripe";
import { captureException } from "@/lib/observability/capture";

const createIntentInputSchema = z.object({
  checkout: checkoutSchema,
  amountMinor: z.number().int().min(1).max(1_000_000_000),
  currency: z.enum(SUPPORTED_CURRENCIES),
});

export type CreateStripeIntentResult =
  | {
      ok: true;
      paymentIntentId: string;
      clientSecret: string;
      publishableKey: string;
      amountMinor: number;
      currency: Currency;
    }
  | {
      ok: false;
      reason: "invalid_input" | "provider_misconfigured" | "provider_error";
      message: string;
    };

export async function createStripeIntent(input: unknown): Promise<CreateStripeIntentResult> {
  const parsed = createIntentInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid_input",
      message: parsed.error.issues[0]?.message ?? "Some checkout details look off.",
    };
  }

  const provider = getPaymentProvider("stripe");
  if (!(provider instanceof StripeProvider)) {
    return {
      ok: false,
      reason: "provider_misconfigured",
      message: "Stripe isn't the active payment provider.",
    };
  }
  const publishableKey = env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  if (!publishableKey) {
    return {
      ok: false,
      reason: "provider_misconfigured",
      message: "Stripe publishable key is missing.",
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
      paymentIntentId: intent.intentId,
      clientSecret: intent.clientSecret,
      publishableKey,
      amountMinor: intent.amountMinor,
      currency: parsed.data.currency,
    };
  } catch (err) {
    captureException(err, { tags: { area: "payment", action: "createStripeIntent" } });
    return {
      ok: false,
      reason: "provider_error",
      message: "Couldn't reach the payment provider. Try again in a moment.",
    };
  }
}
