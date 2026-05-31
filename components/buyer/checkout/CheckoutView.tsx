"use client";

/**
 * <CheckoutView /> — single-page checkout (Spec §B-04 / P3.C046-050).
 *
 *   ┌─────────────────────────────────────────┐
 *   │ ┌─────────────────┬───────────────────┐ │
 *   │ │  Contact        │  Order summary    │ │
 *   │ │  Ship to        │  (sticky on md+)  │ │
 *   │ │  Shipping opt   │  per-line + total │ │
 *   │ │  Payment slot   │  Pay {total} CTA  │ │
 *   │ └─────────────────┴───────────────────┘ │
 *   └─────────────────────────────────────────┘
 *
 * State lives client-side: form values via useState, cart lines via the
 * Zustand store. Country change inside the form (NOT the nav picker)
 * drives the right-column landed-cost recalc — the buyer is mid-checkout
 * and we don't want to mutate the cookie out from under their other tabs
 * until they actually submit. Currency stays as set by the nav picker.
 *
 * Payment flow (Pay → Razorpay/Stripe → order create) lands in P3.C051-
 * C055 + P4.C001+. Today's "Pay" button validates the form, surfaces any
 * inline errors, and routes nowhere — a clear in-line "Payment wires in
 * P3.C051-055" notice sits below the CTA so a tester knows it's a stub.
 */

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { AddressForm } from "@/components/buyer/checkout/AddressForm";
import { CheckoutSummary } from "@/components/buyer/checkout/CheckoutSummary";
import { MobileCheckoutBar } from "@/components/buyer/checkout/MobileCheckoutBar";
import { type CardFormValues, PaymentForm } from "@/components/buyer/checkout/PaymentForm";
import { ShippingOptionCards } from "@/components/buyer/checkout/ShippingOptionCards";
import { toast } from "@/components/ui/Toaster";
import { loadCartView } from "@/lib/cart/server-view";
import { useCart, useCartCount } from "@/lib/cart/store";
import type { CartView } from "@/lib/cart/view-types";
import { cardSchema } from "@/lib/checkout/card-schema";
import { payCheckout } from "@/lib/checkout/pay-action";
import {
  buildCheckoutDefaults,
  type CheckoutCountry,
  type CheckoutInput,
  checkoutSchema,
} from "@/lib/checkout/schema";
import type { Currency } from "@/lib/fx/types";
import { formatCurrency } from "@/lib/i18n/format";
import { createOrder } from "@/lib/orders/create";

export function CheckoutView({
  initialCountry,
  buyerCurrency,
}: {
  initialCountry: CheckoutCountry;
  buyerCurrency: Currency;
}) {
  const items = useCart((s) => s.items);
  const count = useCartCount();

  const [values, setValues] = useState<CheckoutInput>(() => buildCheckoutDefaults(initialCountry));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showErrors, setShowErrors] = useState(false);

  const [card, setCard] = useState<CardFormValues>(() => ({
    holderName: "",
    cardNumber: "",
    expiry: "",
    cvc: "",
    postalCode: "",
  }));
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});

  const [view, setView] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);

  const clear = useCart((s) => s.clear);
  const [isPaying, startPay] = useTransition();
  const router = useRouter();

  // Re-hydrate the right-column summary on items + form-country change.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const lineInputs = items.map((i) => ({
      productId: i.productId,
      variantId: i.variantId,
      qty: i.quantity,
    }));
    loadCartView({
      lines: lineInputs,
      buyerCountry: values.shipTo.country,
      buyerCurrency,
    })
      .then((result) => {
        if (cancelled) return;
        setView(result);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoading(false);
        toast.error("Couldn't refresh the order summary right now.");
      });
    return () => {
      cancelled = true;
    };
  }, [items, values.shipTo.country, buyerCurrency]);

  function onSubmit() {
    // Address + contact first.
    const checkoutResult = checkoutSchema.safeParse(values);
    if (!checkoutResult.success) {
      setShowErrors(true);
      const flat: Record<string, string> = {};
      for (const issue of checkoutResult.error.issues) {
        const path = issue.path.join(".");
        if (!flat[path]) flat[path] = issue.message;
      }
      setErrors(flat);
      toast.error("Fix the highlighted fields above.");
      return;
    }
    setErrors({});

    // Card next.
    const cardWithFallback = {
      ...card,
      postalCode: card.postalCode || values.shipTo.postalCode,
    };
    const cardResult = cardSchema.safeParse(cardWithFallback);
    if (!cardResult.success) {
      setShowErrors(true);
      const flat: Record<string, string> = {};
      for (const issue of cardResult.error.issues) {
        const path = issue.path.join(".");
        if (!flat[path]) flat[path] = issue.message;
      }
      setCardErrors(flat);
      toast.error("Check your card details and try again.");
      return;
    }
    setCardErrors({});

    if (!view) return;
    startPay(async () => {
      const result = await payCheckout({
        checkout: checkoutResult.data,
        amountMinor: view.totalMinor,
        currency: view.currency,
        card: cardResult.data,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      // Payment authorised → finalise the order transactionally. createOrder
      // is idempotent on paymentIntentId, so a retry doesn't double-book.
      const orderResult = await createOrder({
        paymentIntentId: result.intentId,
        paymentProvider: "mock",
        buyerCountry: checkoutResult.data.shipTo.country,
        buyerCurrency: view.currency,
        buyerEmail: checkoutResult.data.contact.email,
        buyerPhone: checkoutResult.data.contact.phone || undefined,
        shipTo: checkoutResult.data.shipTo,
        lines: items.map((i) => ({
          productId: i.productId,
          variantId: i.variantId,
          qty: i.quantity,
        })),
      });
      if (!orderResult.ok) {
        toast.error(orderResult.message);
        return;
      }
      clear();
      router.push(`/orders/${orderResult.orderNumber}`);
    });
  }

  // Resolve the Standard-option label + ETA from the summary's first bundle
  // (multi-seller carts use the *aggregated* shipping; the card shows the
  // first bundle's ETA so the buyer sees a real number, with the parens
  // making it honest below).
  const firstBundle = view?.bundles.find((b) => b.cost !== null);
  const standardLabel = view
    ? formatCurrency(view.shippingMinor, view.currency, { fromMinor: true })
    : null;
  const etaWindow = firstBundle?.cost?.etaBusinessDays ?? null;

  if (count === 0) {
    return <CheckoutSummary view={null} loading={false} onPay={() => {}} payDisabled />;
  }

  return (
    <>
      <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_360px] md:gap-12">
        <div className="flex flex-col gap-12">
          <AddressForm
            values={values}
            errors={errors}
            onChange={setValues}
            showErrors={showErrors}
          />

          <section>
            <h2 className="font-serif text-h3 mb-1">Shipping</h2>
            <p className="text-body-sm text-stone mb-5">
              Each seller's bundle ships separately — the summary on the right shows the combined
              cost.
            </p>
            <ShippingOptionCards
              value={values.shippingOption}
              onChange={(next) => setValues({ ...values, shippingOption: next })}
              standardPriceLabel={standardLabel}
              etaWindow={etaWindow}
            />
          </section>

          <section>
            <h2 className="font-serif text-h3 mb-1">Payment</h2>
            <p className="text-body-sm text-stone mb-5">
              Mocked provider today — real Razorpay International / Stripe land in Phase 4. Payment
              is held in escrow until you confirm delivery.
            </p>
            <PaymentForm
              values={card}
              errors={cardErrors}
              onChange={setCard}
              showErrors={showErrors}
              prefillPostalCode={values.shipTo.postalCode}
            />
          </section>
        </div>

        {/* Desktop right column. Hidden under md so the
            MobileCheckoutBar (rendered below, fixed-positioned) becomes
            the single primary CTA — avoids the long form pushing the
            Pay button off-screen on phones. */}
        <div className="hidden md:block">
          <CheckoutSummary
            view={view}
            loading={loading || isPaying}
            onPay={onSubmit}
            payDisabled={count === 0}
          />
        </div>
      </div>

      <MobileCheckoutBar
        view={view}
        loading={loading || isPaying}
        onPay={onSubmit}
        payDisabled={count === 0}
      />
    </>
  );
}
