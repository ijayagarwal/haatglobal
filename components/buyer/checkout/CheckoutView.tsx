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

import { useEffect, useState } from "react";
import { AddressForm } from "@/components/buyer/checkout/AddressForm";
import { CheckoutSummary } from "@/components/buyer/checkout/CheckoutSummary";
import { ShippingOptionCards } from "@/components/buyer/checkout/ShippingOptionCards";
import { toast } from "@/components/ui/Toaster";
import { loadCartView } from "@/lib/cart/server-view";
import { useCart, useCartCount } from "@/lib/cart/store";
import type { CartView } from "@/lib/cart/view-types";
import {
  buildCheckoutDefaults,
  type CheckoutCountry,
  type CheckoutInput,
  checkoutSchema,
} from "@/lib/checkout/schema";
import type { Currency } from "@/lib/fx/types";
import { formatCurrency } from "@/lib/i18n/format";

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

  const [view, setView] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);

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
    const result = checkoutSchema.safeParse(values);
    if (!result.success) {
      setShowErrors(true);
      const flat: Record<string, string> = {};
      for (const issue of result.error.issues) {
        const path = issue.path.join(".");
        if (!flat[path]) flat[path] = issue.message;
      }
      setErrors(flat);
      toast.error("Fix the highlighted fields and try again.");
      return;
    }
    setErrors({});
    // Payment wires in P3.C051-C055 — until then, an honest stub.
    toast.info("Payment wires in P3.C051-055 — your shipping info is ready when it does.");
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
    <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_360px] md:gap-12">
      <div className="flex flex-col gap-12">
        <AddressForm values={values} errors={errors} onChange={setValues} showErrors={showErrors} />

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
            Card, Apple Pay, Google Pay, PayPal — wires in P3.C051-055 with mock providers, then
            real Razorpay International (P4.C001+).
          </p>
          <div className="border-mist bg-bone-d rounded-card border border-dashed p-6">
            <p className="text-body-sm text-stone italic">
              Payment surface lands next stretch. Until then, "Pay" validates your shipping info and
              surfaces any issues inline.
            </p>
          </div>
        </section>
      </div>

      <CheckoutSummary view={view} loading={loading} onPay={onSubmit} payDisabled={count === 0} />
    </div>
  );
}
