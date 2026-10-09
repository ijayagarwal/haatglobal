"use client";

/**
 * <StripePaymentSlot /> — Build Spec §15, Plan P4.C008.
 *
 * Drop-in replacement for the haat card form when
 * PAYMENT_PROVIDER=stripe. Wraps Stripe's Payment Element (the modern
 * unified surface that covers cards, Apple Pay, Google Pay, link, +
 * BNPL once the account allows it).
 *
 * Flow:
 *
 *   1. The Payment section opens here with a "Pay with Stripe" CTA
 *      because we don't have the clientSecret yet — fetching it lazily
 *      avoids creating a PaymentIntent every time someone lands on
 *      /checkout (Stripe rate-limits idle intents).
 *
 *   2. Tapping that CTA calls createStripeIntent — the parent's
 *      onIntentReady callback receives the (publishableKey, clientSecret)
 *      pair which Stripe Elements needs to mount.
 *
 *   3. Once mounted, the buyer enters payment details inside Stripe's
 *      iframe (PCI-out-of-scope for haat). Tapping "Pay" calls
 *      stripe.confirmPayment with the address as billing_details, and
 *      Stripe drives 3DS / wallet auth if needed.
 *
 *   4. On confirmation success, the parent's onConfirmed handler runs
 *      with the PaymentIntent id — the same paymentIntentId createOrder
 *      consumes for the rest of the haat pipeline.
 *
 * The lazy-intent pattern means the desktop summary + mobile bar Pay
 * buttons can't trigger this flow from a single click — Stripe Elements
 * needs to be mounted with a clientSecret BEFORE confirmPayment fires.
 * So this surface owns its own Pay button visually; we hide the
 * summary's Pay button on Stripe mode by passing it as disabled. The
 * UX is: address + shipping above → "Pay with Stripe" here → modal
 * inside the page.
 */

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { useState, useTransition } from "react";
import { checkoutLinesFrom } from "@/components/buyer/checkout/book-order";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { useCart } from "@/lib/cart/store";
import type { CartView } from "@/lib/cart/view-types";
import { type CheckoutInput, checkoutSchema } from "@/lib/checkout/schema";
import { createStripeIntent } from "@/lib/checkout/stripe-actions";
import { formatCurrency } from "@/lib/i18n/format";

// loadStripe is cached at module scope per Stripe's docs — caching avoids
// re-fetching the JS SDK on every component mount.
const stripePromiseCache = new Map<string, Promise<Stripe | null>>();
function getStripePromise(publishableKey: string): Promise<Stripe | null> {
  const cached = stripePromiseCache.get(publishableKey);
  if (cached) return cached;
  const promise = loadStripe(publishableKey);
  stripePromiseCache.set(publishableKey, promise);
  return promise;
}

export function StripePaymentSlot({
  view,
  values,
  discountCode,
  payableMinor,
  validate,
  onConfirmed,
}: {
  view: CartView | null;
  values: CheckoutInput;
  /** Applied discount code — the server re-prices with it. */
  discountCode?: string;
  /** What the summary shows as payable (total − discount) — for the label. */
  payableMinor: number;
  /** Asks the parent to surface form-level errors when validation fails. */
  validate: () => boolean;
  /** Fires once Stripe confirms the PaymentIntent; parent calls createOrder. */
  onConfirmed: (paymentIntentId: string) => void;
}) {
  const items = useCart((s) => s.items);
  const [intent, setIntent] = useState<{
    paymentIntentId: string;
    clientSecret: string;
    publishableKey: string;
  } | null>(null);
  const [isCreating, startCreate] = useTransition();

  function onCreate() {
    if (!view) return;
    if (!validate()) return;
    const parsed = checkoutSchema.safeParse(values);
    if (!parsed.success) return;
    startCreate(async () => {
      // Lines + code only; the server computes what Stripe collects.
      const result = await createStripeIntent({
        checkout: parsed.data,
        lines: checkoutLinesFrom(items),
        discountCode,
        currency: view.currency,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setIntent({
        paymentIntentId: result.paymentIntentId,
        clientSecret: result.clientSecret,
        publishableKey: result.publishableKey,
      });
    });
  }

  if (!intent) {
    const totalLabel = view ? formatCurrency(payableMinor, view.currency, { fromMinor: true }) : "";
    return (
      <div className="flex flex-col gap-4">
        <Button
          variant="primary-ink"
          size="lg"
          className="w-full"
          onClick={onCreate}
          disabled={isCreating || !view}
        >
          {isCreating ? "Opening Stripe…" : `Pay with Stripe${view ? ` · ${totalLabel}` : ""}`}
        </Button>
        <p className="text-caption text-stone leading-relaxed">
          Card · Apple Pay · Google Pay · Link — handled by Stripe. Your card details never touch
          haat servers. Payment is held in escrow until you confirm delivery.
        </p>
      </div>
    );
  }

  return (
    <Elements
      key={intent.paymentIntentId} // remount when intent changes
      stripe={getStripePromise(intent.publishableKey)}
      options={{
        clientSecret: intent.clientSecret,
        // Match haat's editorial restraint — ink primary, no rounded
        // bubblegum corners. The rest defaults to Stripe's "stripe"
        // appearance which is neutral.
        appearance: {
          theme: "stripe",
          variables: {
            colorPrimary: "#14110C",
            colorBackground: "#FFFFFF",
            colorText: "#14110C",
            fontFamily: "Inter, system-ui, sans-serif",
            borderRadius: "4px",
          },
        },
      }}
    >
      <StripeConfirmForm
        view={view}
        values={values}
        payableMinor={payableMinor}
        paymentIntentId={intent.paymentIntentId}
        onConfirmed={onConfirmed}
      />
    </Elements>
  );
}

function StripeConfirmForm({
  view,
  values,
  payableMinor,
  paymentIntentId,
  onConfirmed,
}: {
  view: CartView | null;
  values: CheckoutInput;
  payableMinor: number;
  paymentIntentId: string;
  onConfirmed: (paymentIntentId: string) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);

  async function onPay() {
    if (!stripe || !elements || !view) return;
    setSubmitting(true);
    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      // confirmParams.return_url is required by Stripe even when we
      // don't actually redirect — `redirect: "if_required"` keeps the
      // buyer on /checkout for inline methods (most cards) and only
      // routes through the URL for methods that require it (e.g. 3DS,
      // certain BNPL flows). The URL points back at /orders/{intentId}
      // where the buyer ultimately lands after createOrder runs.
      confirmParams: {
        return_url: `${window.location.origin}/checkout?return_intent=${paymentIntentId}`,
        payment_method_data: {
          billing_details: {
            name: values.shipTo.fullName,
            email: values.contact.email,
            phone: values.contact.phone || undefined,
            address: {
              line1: values.shipTo.line1,
              line2: values.shipTo.line2 || undefined,
              city: values.shipTo.city,
              state: values.shipTo.region,
              postal_code: values.shipTo.postalCode,
              country: values.shipTo.country,
            },
          },
        },
      },
      redirect: "if_required",
    });
    if (error) {
      toast.error(error.message ?? "Payment could not be confirmed.");
      setSubmitting(false);
      return;
    }
    if (paymentIntent?.status === "succeeded") {
      onConfirmed(paymentIntent.id);
      // Don't reset submitting — parent will navigate away on success.
      return;
    }
    // Any other status (requires_action, processing) is handled by
    // Stripe's own UI re-rendering inside the Element. We restore the
    // button so the buyer can retry if Stripe surfaced an error in
    // the Element rather than the result.
    setSubmitting(false);
  }

  const totalLabel = view ? formatCurrency(payableMinor, view.currency, { fromMinor: true }) : "";

  return (
    <div className="flex flex-col gap-5">
      <PaymentElement options={{ layout: "tabs" }} />
      <Button
        variant="primary-ink"
        size="lg"
        className="w-full"
        onClick={onPay}
        disabled={!stripe || !elements || submitting}
      >
        {submitting ? "Confirming…" : `Pay ${totalLabel}`}
      </Button>
      <p className="text-caption text-stone leading-relaxed">
        Payment is held in escrow until you confirm delivery.
      </p>
    </div>
  );
}
