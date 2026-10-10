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

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { AddressForm } from "@/components/buyer/checkout/AddressForm";
import { bookOrder, checkoutLinesFrom } from "@/components/buyer/checkout/book-order";
import { CheckoutSummary } from "@/components/buyer/checkout/CheckoutSummary";
import type { AppliedDiscount } from "@/components/buyer/checkout/DiscountCodeField";
import { MobileCheckoutBar } from "@/components/buyer/checkout/MobileCheckoutBar";
import { type CardFormValues, PaymentForm } from "@/components/buyer/checkout/PaymentForm";
import { PayPalCheckoutSlot } from "@/components/buyer/checkout/PayPalCheckoutSlot";
import { RazorpayCheckoutNotice } from "@/components/buyer/checkout/RazorpayCheckoutNotice";
import { ShippingOptionCards } from "@/components/buyer/checkout/ShippingOptionCards";
import { StripePaymentSlot } from "@/components/buyer/checkout/StripePaymentSlot";
import { toast } from "@/components/ui/Toaster";
import { loadCartView } from "@/lib/cart/server-view";
import { useCart, useCartCount } from "@/lib/cart/store";
import type { CartView } from "@/lib/cart/view-types";
import { cardSchema } from "@/lib/checkout/card-schema";
import { payCheckout } from "@/lib/checkout/pay-action";
import { createRazorpayOrder, verifyRazorpayPayment } from "@/lib/checkout/razorpay-actions";
import {
  buildCheckoutDefaults,
  type CheckoutCountry,
  type CheckoutInput,
  checkoutSchema,
} from "@/lib/checkout/schema";
import type { Currency } from "@/lib/fx/types";
import { formatCurrency } from "@/lib/i18n/format";
import { methodsForDestination } from "@/lib/integrations/payment/routing";

// Minimal shape of the Razorpay Checkout widget surface we touch.
// Mirrors the Razorpay docs without pulling in the official npm
// package (the surface is small + stable; a TypeError if it ever
// changes is loud, not silent).
type RazorpayResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
type RazorpayOptions = {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description?: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color?: string };
  handler: (response: RazorpayResponse) => void;
  modal?: { ondismiss?: () => void };
};
type RazorpayInstance = { open: () => void };
declare global {
  interface Window {
    Razorpay?: new (opts: RazorpayOptions) => RazorpayInstance;
  }
}

type PaymentMethod = "mock" | "razorpay" | "stripe" | "paypal";

/**
 * The default payment method for a destination. India settles in INR via
 * Razorpay (UPI / cards / netbanking); every other corridor leads with
 * PayPal as the primary option, falling back to the first enabled method.
 */
function defaultPaymentMethod(isIndia: boolean, methods: PaymentMethod[]): PaymentMethod {
  if (isIndia) {
    return methods.includes("razorpay") ? "razorpay" : (methods[0] ?? "mock");
  }
  if (methods.includes("paypal")) return "paypal";
  return methods[0] ?? "mock";
}

export function CheckoutView({
  initialCountry,
  buyerCurrency,
  enabledMethods,
  paypalPublicClientId,
  paypalEnv,
  prefilled,
  savedMethods,
}: {
  initialCountry: CheckoutCountry;
  buyerCurrency: Currency;
  /** Payment methods the buyer can choose from, resolved server-side from
   *  PAYMENT_PROVIDER. One entry = single-method checkout (no picker);
   *  more than one = buyer-choice (Razorpay + PayPal). The first entry is
   *  the default selection. */
  enabledMethods: Array<"mock" | "razorpay" | "stripe" | "paypal">;
  /** Public client id for the PayPal Smart Button SDK. Only meaningful
   *  when PayPal is among enabledMethods; the page passes null otherwise. */
  paypalPublicClientId: string | null;
  paypalEnv: "sandbox" | "live";
  /** Returning-buyer prefill (P4.C067 quick checkout). When the buyer
   *  is signed in + has a default address on file, this lands the
   *  form already filled in. */
  prefilled?: {
    email?: string;
    phone?: string;
    shipTo?: {
      fullName?: string;
      line1?: string;
      line2?: string;
      city?: string;
      region?: string;
      postalCode?: string;
      country?: string;
    };
  };
  /** Saved card descriptors for the saved-method picker (P4.C067).
   *  Each item is decorative — the brand + last4 the buyer sees, and
   *  the id the eventual quick-charge action uses. */
  savedMethods?: Array<{
    id: string;
    brand: string | null;
    last4: string | null;
    isDefault: boolean;
  }>;
}) {
  const items = useCart((s) => s.items);
  const count = useCartCount();

  // The buyer's chosen payment method. Initialised to the destination's
  // default — PayPal for international orders, Razorpay for India (see
  // defaultPaymentMethod). The correcting effect below keeps it valid when
  // the buyer changes country mid-checkout. `paymentProvider` aliases it so
  // the flow dispatch + slot render below read a single value.
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>(() =>
    defaultPaymentMethod(initialCountry === "IN", enabledMethods),
  );
  const paymentProvider = selectedMethod;
  // Payment methods on the roadmap — shown disabled so buyers know more is
  // coming. Anything already live (in enabledMethods) is filtered out.
  const COMING_SOON: Array<{ key: string; label: string; sub: string }> = [
    { key: "applepay", label: "Apple Pay", sub: "coming soon" },
    { key: "googlepay", label: "Google Pay", sub: "coming soon" },
    { key: "stripe", label: "International cards", sub: "via Stripe · coming soon" },
  ].filter((m) => !enabledMethods.includes(m.key as (typeof enabledMethods)[number]));

  const [values, setValues] = useState<CheckoutInput>(() => {
    // Coerce prefilled.shipTo.country (string) to CheckoutCountry only
    // when it's one of the supported destinations — otherwise fall
    // through to initialCountry. Prevents an out-of-list country
    // (e.g. an old saved address from a country we've since dropped)
    // from breaking the form.
    return buildCheckoutDefaults(initialCountry, prefilled);
  });
  // Discount preview. The client holds only the CODE — createOrder
  // re-resolves what it is worth against the subtotal it charges.
  const [discount, setDiscount] = useState<AppliedDiscount | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showErrors, setShowErrors] = useState(false);

  // India settles in INR via Razorpay only (UPI / cards / netbanking on
  // domestic rails); every other destination keeps the full enabled set.
  // The rule lives in lib/integrations/payment/routing so createOrder can
  // enforce the same thing server-side — this picker is presentation.
  const isIndia = values.shipTo.country === "IN";
  const effectiveMethods = useMemo<PaymentMethod[]>(
    () => methodsForDestination(values.shipTo.country, enabledMethods),
    [values.shipTo.country, enabledMethods],
  );

  // Keep the selection valid + sensible across a country change: if the
  // current pick is no longer offered (e.g. PayPal after switching to
  // India), fall back to the destination's default.
  useEffect(() => {
    setSelectedMethod((prev) =>
      effectiveMethods.includes(prev) ? prev : defaultPaymentMethod(isIndia, effectiveMethods),
    );
  }, [effectiveMethods, isIndia]);

  // Show the method section whenever a real provider is live — even with a
  // single live method, so the "coming soon" roadmap (Apple Pay, Google
  // Pay, Stripe cards) stays visible. Pure mock/dev mode keeps the clean
  // card form with no picker.
  const realMethods = effectiveMethods.filter((m) => m !== "mock");
  const showMethodPicker = realMethods.length > 0;

  // P4.C069 — persistent payment-failure banner. Survives until the
  // buyer retries successfully or dismisses. The toast still fires
  // on the same failure so the buyer's eye lands on it immediately,
  // but the banner stays so a slower / distracted retry path doesn't
  // lose the reason.
  const [lastPaymentError, setLastPaymentError] = useState<string | null>(null);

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

  // Set the moment an order is booked (any payment method). Drives the
  // "order received" confirmation screen below.
  const [placedOrderNumber, setPlacedOrderNumber] = useState<string | null>(null);

  // One finalize path for every method. Flipping placedOrderNumber BEFORE
  // clear() means the confirmation screen wins the re-render — the buyer
  // never sees the empty-cart state flash between the cart clearing and
  // the redirect to the order page landing.
  // trackingPath carries the order's access key, so the confirmation opens
  // for guests too (lib/orders/access-key.ts).
  function finalizeOrder(orderNumber: string, trackingPath: string) {
    setPlacedOrderNumber(orderNumber);
    clear();
    router.push(trackingPath);
  }

  // Re-hydrate the right-column summary on items + form-country change.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const lineInputs = checkoutLinesFrom(items);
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

  /**
   * Address-only validation, shared by the mock-flow onSubmit and the
   * Razorpay flow's pre-modal gate. Returns true when the address
   * passes the same schema either path goes through. Side-effects:
   * surfaces inline errors + an error toast on failure.
   */
  function validateAddressOnly(): boolean {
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
      return false;
    }
    setErrors({});
    return true;
  }

  function onSubmit() {
    if (!view) return;
    if (!validateAddressOnly()) return;
    const checkoutResult = checkoutSchema.safeParse(values);
    if (!checkoutResult.success) return; // narrows for TS

    if (paymentProvider === "razorpay") {
      // Razorpay opens its own hosted widget — no card form to gate
      // against; address is the only client-side check before the
      // modal launches.
      startPay(() => runRazorpayFlow(checkoutResult.data));
      return;
    }
    if (paymentProvider === "stripe" || paymentProvider === "paypal") {
      // Stripe Elements + PayPal Smart Button are mounted inline below
      // — the buyer's primary "Pay" action lives on those surfaces,
      // not the summary's button. The summary CTA just scrolls there
      // to make the affordance obvious.
      document.getElementById("payment-slot")?.scrollIntoView({ behavior: "smooth" });
      return;
    }

    // Mock-provider flow — card form must pass before payment.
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

    startPay(async () => {
      // No amount is sent. The server prices the cart from these lines and
      // charges what it computes — see lib/checkout/authoritative-total.ts.
      const result = await payCheckout({
        checkout: checkoutResult.data,
        currency: view.currency,
        lines: checkoutLinesFrom(items),
        discountCode: discount?.code,
        card: cardResult.data,
      });
      if (!result.ok) {
        toast.error(result.message);
        setLastPaymentError(result.message);
        return;
      }
      setLastPaymentError(null);
      // Payment authorised → finalise the order transactionally. createOrder
      // is idempotent on paymentIntentId, so a retry doesn't double-book.
      const orderResult = await bookOrder({
        paymentIntentId: result.intentId,
        paymentProvider: "mock",
        buyerCountry: checkoutResult.data.shipTo.country,
        buyerCurrency: view.currency,
        buyerEmail: checkoutResult.data.contact.email,
        buyerPhone: checkoutResult.data.contact.phone || undefined,
        shipTo: checkoutResult.data.shipTo,
        discountCode: discount?.code,
        lines: checkoutLinesFrom(items),
      });
      if (!orderResult.ok) {
        toast.error(orderResult.message);
        return;
      }
      finalizeOrder(orderResult.orderNumber, orderResult.trackingPath);
    });
  }

  /**
   * Razorpay path. The widget loads via the <Script /> tag on
   * app/(storefront)/checkout/page.tsx and lives on window.Razorpay;
   * we open it with the server-issued order_id, then verify the
   * widget's response signature server-side before booking the order.
   * The whole flow is driven by the same onSubmit -> startPay path
   * the mock uses, so the desktop summary + mobile bar Pay buttons
   * trigger it without component-level forking.
   */
  async function runRazorpayFlow(parsedCheckout: CheckoutInput): Promise<void> {
    if (!view) return;
    if (!window.Razorpay) {
      toast.error("Payment isn't ready yet. Wait a moment and try again.");
      return;
    }
    // The server prices the cart itself — we name the lines + the code,
    // never an amount (see lib/checkout/razorpay-actions.ts).
    const created = await createRazorpayOrder({
      checkout: parsedCheckout,
      lines: checkoutLinesFrom(items),
      discountCode: discount?.code,
      currency: view.currency,
    });
    if (!created.ok) {
      toast.error(created.message);
      return;
    }
    const RazorpayCtor = window.Razorpay;
    if (!RazorpayCtor) {
      toast.error("Payment isn't ready yet. Wait a moment and try again.");
      return;
    }
    const rz = new RazorpayCtor({
      key: created.razorpayKeyId,
      order_id: created.razorpayOrderId,
      amount: created.amountMinor,
      currency: created.currency,
      name: "haat",
      description: `${items.length} ${items.length === 1 ? "piece" : "pieces"} · made in India`,
      prefill: {
        email: created.buyerEmail,
        contact: created.buyerPhone ?? undefined,
        name: created.buyerName,
      },
      // Brand-match the modal's primary action so it isn't a stock blue.
      theme: { color: "#14110C" },
      handler: (response) => {
        void completeRazorpayPayment(response, parsedCheckout);
      },
      modal: {
        // Quiet dismiss — same UX as Stripe / PayPal close-without-pay.
        ondismiss: () => {},
      },
    });
    rz.open();
  }

  async function completeRazorpayPayment(
    response: RazorpayResponse,
    parsedCheckout: CheckoutInput,
  ): Promise<void> {
    if (!view) return;
    const verified = await verifyRazorpayPayment({
      razorpayOrderId: response.razorpay_order_id,
      razorpayPaymentId: response.razorpay_payment_id,
      razorpaySignature: response.razorpay_signature,
    });
    if (!verified.ok) {
      toast.error(verified.message);
      return;
    }
    const orderResult = await bookOrder({
      paymentIntentId: verified.paymentIntentId,
      paymentProvider: "razorpay",
      buyerCountry: parsedCheckout.shipTo.country,
      buyerCurrency: view.currency,
      buyerEmail: parsedCheckout.contact.email,
      buyerPhone: parsedCheckout.contact.phone || undefined,
      shipTo: parsedCheckout.shipTo,
      discountCode: discount?.code,
      lines: checkoutLinesFrom(items),
    });
    if (!orderResult.ok) {
      toast.error(orderResult.message);
      return;
    }
    finalizeOrder(orderResult.orderNumber, orderResult.trackingPath);
  }

  /**
   * Stripe path. Stripe Elements confirms inside the iframe; once it
   * resolves with a succeeded PaymentIntent, this callback receives
   * the intent id and books the haat order using the same idempotent
   * createOrder path the mock + razorpay flows use.
   */
  async function onStripeConfirmed(paymentIntentId: string): Promise<void> {
    if (!view) return;
    const parsed = checkoutSchema.safeParse(values);
    if (!parsed.success) return;
    const orderResult = await bookOrder({
      paymentIntentId,
      paymentProvider: "stripe",
      buyerCountry: parsed.data.shipTo.country,
      buyerCurrency: view.currency,
      buyerEmail: parsed.data.contact.email,
      buyerPhone: parsed.data.contact.phone || undefined,
      shipTo: parsed.data.shipTo,
      // The discount the buyer saw in the summary was previously dropped on
      // this path — Stripe charged (and the order recorded) the full total.
      discountCode: discount?.code,
      lines: checkoutLinesFrom(items),
    });
    if (!orderResult.ok) {
      toast.error(orderResult.message);
      return;
    }
    finalizeOrder(orderResult.orderNumber, orderResult.trackingPath);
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

  // Order booked → show the confirmation while the redirect to the order
  // page resolves. Placed above the empty-cart guard on purpose: clear()
  // empties the cart in the same tick, and without this the buyer would
  // see "Your cart is empty" instead of "order received".
  if (placedOrderNumber) {
    return <OrderPlacedInterstitial orderNumber={placedOrderNumber} />;
  }

  if (count === 0) {
    return (
      <CheckoutSummary
        view={null}
        loading={false}
        onPay={() => {}}
        payDisabled
        discount={null}
        onDiscountChange={() => {}}
      />
    );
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

          <section id="payment-slot">
            <h2 className="font-serif text-h3 mb-1">Payment</h2>

            {isIndia && (
              <p className="text-caption text-stone mb-4">
                Orders within India are billed in INR and settled securely via Razorpay — card, UPI,
                or netbanking.
              </p>
            )}

            {/* Method picker. Live providers are selectable; roadmap
                providers render disabled with a "coming soon" tag so the
                buyer sees what's landing without a dead control. Switching
                resets the payment-error banner so a failed attempt on one
                method doesn't linger over the other. */}
            {showMethodPicker && (
              <fieldset className="mb-5 grid gap-2 sm:grid-cols-2">
                {realMethods.map((method) => {
                  const label =
                    method === "razorpay"
                      ? "Card · UPI · Netbanking"
                      : method === "paypal"
                        ? "PayPal"
                        : method === "stripe"
                          ? "International cards"
                          : "Test card";
                  const sub =
                    method === "razorpay"
                      ? "via Razorpay"
                      : method === "paypal"
                        ? "via PayPal"
                        : method === "stripe"
                          ? "via Stripe"
                          : null;
                  const active = selectedMethod === method;
                  return (
                    <label
                      key={method}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-card border p-4 transition-colors ${
                        active ? "border-ink bg-bone-d" : "border-mist hover:border-stone"
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={method}
                        checked={active}
                        onChange={() => {
                          setSelectedMethod(method);
                          setLastPaymentError(null);
                        }}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="text-body text-ink block font-medium leading-tight">
                          {label}
                        </span>
                        {sub && <span className="text-caption text-stone block">{sub}</span>}
                      </span>
                    </label>
                  );
                })}

                {/* Roadmap — disabled, non-selectable. */}
                {COMING_SOON.map((method) => (
                  <div
                    key={method.key}
                    aria-disabled
                    className="border-mist/60 bg-bone-d/40 flex items-start gap-2.5 rounded-card border border-dashed p-4 opacity-70"
                  >
                    <span
                      aria-hidden
                      className="border-stone/40 mt-0.5 inline-block h-4 w-4 shrink-0 rounded-full border"
                    />
                    <span className="min-w-0">
                      <span className="text-body text-stone block font-medium leading-tight">
                        {method.label}
                      </span>
                      <span className="text-caption text-stone/70 block">{method.sub}</span>
                    </span>
                  </div>
                ))}
              </fieldset>
            )}

            <p className="text-body-sm text-stone mb-5">
              {paymentProvider === "razorpay"
                ? "Card, UPI, and netbanking via Razorpay. Held in escrow until you confirm delivery."
                : paymentProvider === "stripe"
                  ? "Stripe handles the payment securely. Held in escrow until you confirm delivery."
                  : paymentProvider === "paypal"
                    ? "Pay with your PayPal balance or a card via PayPal. Held in escrow until you confirm delivery."
                    : "Test mode — no card is charged during early access. Payment is held in escrow until you confirm delivery."}
            </p>
            {paymentProvider === "razorpay" ? (
              <RazorpayCheckoutNotice />
            ) : paymentProvider === "stripe" ? (
              <StripePaymentSlot
                view={view}
                values={values}
                discountCode={discount?.code}
                payableMinor={
                  view ? Math.max(0, view.totalMinor - (discount?.amountMinor ?? 0)) : 0
                }
                validate={validateAddressOnly}
                onConfirmed={onStripeConfirmed}
              />
            ) : paymentProvider === "paypal" && paypalPublicClientId ? (
              // PayPal's Smart Button mounts inline; the buyer's
              // primary "Pay" action lives on the PayPal button itself
              // (the summary's CTA scrolls them down here).
              <PayPalCheckoutSlot
                view={view}
                values={values}
                discountCode={discount?.code}
                payableMinor={
                  view ? Math.max(0, view.totalMinor - (discount?.amountMinor ?? 0)) : 0
                }
                validate={validateAddressOnly}
                publicClientId={paypalPublicClientId}
                paypalEnv={paypalEnv}
                onPlaced={finalizeOrder}
              />
            ) : (
              <>
                {lastPaymentError && (
                  <div
                    role="alert"
                    className="border-madder bg-madder-l/30 rounded-card mb-4 flex items-start justify-between gap-3 border p-3"
                  >
                    <div>
                      <p className="text-label text-madder uppercase tracking-[1.5px] mb-1">
                        Payment couldn't go through
                      </p>
                      <p className="text-body-sm text-ink">{lastPaymentError}</p>
                      <p className="text-caption text-stone mt-1">
                        Your cart is safe. Try a different card or method below.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLastPaymentError(null)}
                      className="text-caption text-stone hover:text-ink"
                      aria-label="Dismiss payment error"
                    >
                      ✕
                    </button>
                  </div>
                )}
                {savedMethods && savedMethods.length > 0 && (
                  <div className="border-mist bg-bone-d/30 rounded-card mb-4 border p-3">
                    <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
                      Saved cards
                    </p>
                    <ul className="flex flex-col gap-1">
                      {savedMethods.map((m) => (
                        <li key={m.id} className="text-body-sm text-ink flex items-center gap-2">
                          <span className="text-stone">·</span>
                          <span>
                            {(m.brand ?? "Card").charAt(0).toUpperCase() +
                              (m.brand ?? "Card").slice(1)}{" "}
                            ending {m.last4 ?? "••••"}
                            {m.isDefault && (
                              <span className="text-stone ms-2 text-caption">default</span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-caption text-stone mt-2">
                      One-tap payment with a saved card is coming soon — for now, enter your card
                      below.
                    </p>
                  </div>
                )}
                <PaymentForm
                  values={card}
                  errors={cardErrors}
                  onChange={setCard}
                  showErrors={showErrors}
                  prefillPostalCode={values.shipTo.postalCode}
                />
              </>
            )}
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
            discount={discount}
            onDiscountChange={setDiscount}
          />
        </div>
      </div>

      <MobileCheckoutBar
        view={view}
        loading={loading || isPaying}
        onPay={onSubmit}
        payDisabled={count === 0}
        discountMinor={discount?.amountMinor ?? 0}
      />
    </>
  );
}

/**
 * Post-payment confirmation. Shown the instant an order is booked, while
 * the redirect to the full order-tracking page resolves. Reassures the
 * buyer their order landed (no empty-cart flash) and carries a manual
 * link in case the client-side navigation is slow.
 */
function OrderPlacedInterstitial({ orderNumber }: { orderNumber: string }) {
  return (
    <div className="mx-auto max-w-md py-20 text-center md:py-28">
      <p className="text-label text-sage mb-3 uppercase tracking-[2px]">Order received</p>
      <h1 className="font-serif text-h1 text-ink mb-4 leading-tight">
        Thank you — your order's in.
      </h1>
      <p className="text-body text-stone mb-2 leading-relaxed">
        We're taking you to your confirmation now. Payment is held safely in escrow until you
        confirm delivery.
      </p>
      <p className="text-caption text-stone mb-8 font-mono">Order {orderNumber}</p>
      <Link
        href={`/orders/${orderNumber}`}
        className="text-ink text-body-sm underline underline-offset-4 hover:text-madder"
      >
        View your order →
      </Link>
    </div>
  );
}
