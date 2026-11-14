"use client";

/**
 * <PayPalCheckoutSlot /> — Build Spec §15, Plan P4.C013.
 *
 * The Payment section's content when PAYMENT_PROVIDER=paypal. Wraps
 * the PayPal Smart Button via @paypal/react-paypal-js: an editorial
 * affordance over PayPal's own brand button that handles the entire
 * modal-or-redirect approval flow.
 *
 * Flow:
 *
 *   1. <PayPalScriptProvider /> loads PayPal's checkout.js with the
 *      public client id (NEXT_PUBLIC_PAYPAL_CLIENT_ID). Lazy — the
 *      SDK doesn't download under PAYMENT_PROVIDER=mock/razorpay/stripe.
 *
 *   2. <PayPalButtons /> renders PayPal's branded button row. On tap
 *      its createOrder hook runs — we validate the address, then call
 *      the createPayPalOrder server action which opens a PayPal Order
 *      via the v2 API. The hook returns the PayPal order id; the
 *      button opens PayPal's modal with it.
 *
 *   3. The buyer signs in to PayPal (or uses their existing PayPal
 *      session) and approves. PayPal calls our onApprove handler with
 *      the order id.
 *
 *   4. onApprove calls capturePayPalOrder — server actually moves the
 *      money via PayPal's Orders/capture API. On success it returns
 *      the order id as the paymentIntentId; we then call createOrder
 *      (the same path the mock/Razorpay/Stripe flows use) and
 *      router.push to the order confirmation.
 *
 * PayPal SDK is dependency-quiet under PAYMENT_PROVIDER=mock — the
 * component never mounts because /checkout's conditional render gates
 * on paymentProvider === "paypal".
 */

import { PayPalButtons, PayPalScriptProvider } from "@paypal/react-paypal-js";
import { bookOrder, checkoutLinesFrom } from "@/components/buyer/checkout/book-order";
import { toast } from "@/components/ui/Toaster";
import { useCart } from "@/lib/cart/store";
import type { CartView } from "@/lib/cart/view-types";
import { capturePayPalOrder, createPayPalOrder } from "@/lib/checkout/paypal-actions";
import { paypalSettlementCurrency } from "@/lib/checkout/paypal-currency";
import { type CheckoutInput, checkoutSchema } from "@/lib/checkout/schema";
import { formatCurrency } from "@/lib/i18n/format";

export function PayPalCheckoutSlot({
  view,
  values,
  discountCode,
  payableMinor,
  validate,
  publicClientId,
  paypalEnv,
  onPlaced,
}: {
  view: CartView | null;
  values: CheckoutInput;
  /** Applied discount code, if any. The server re-prices with it; it used to
   *  be dropped here, so PayPal buyers were charged the undiscounted total. */
  discountCode?: string;
  /** What the summary shows as payable (total − discount) — for the label. */
  payableMinor: number;
  /** Asks the parent to surface form-level errors when validation fails. */
  validate: () => boolean;
  /** NEXT_PUBLIC_PAYPAL_CLIENT_ID — passed in from the SSR page so the
   *  SDK loads with the correct merchant. */
  publicClientId: string;
  /** "sandbox" | "live" — controls which PayPal endpoint the SDK hits. */
  paypalEnv: "sandbox" | "live";
  /** Called with the booked order number once createOrder succeeds. The
   *  parent owns the "order received" confirmation + cart clear + redirect
   *  so every payment method shares one finalize path. */
  onPlaced: (orderNumber: string, trackingPath: string) => void;
}) {
  const items = useCart((s) => s.items);

  if (!view) return null;
  const totalLabel = formatCurrency(payableMinor, view.currency, { fromMinor: true });
  // PayPal cannot take INR (abroad) or AED: those settle in USD, and the SDK,
  // the order and the booking must all use the same currency.
  const payCurrency = paypalSettlementCurrency(view.currency);

  return (
    <div className="flex flex-col gap-4">
      <PayPalScriptProvider
        options={{
          clientId: publicClientId,
          currency: payCurrency,
          // The "intent" here is the OAuth-flow intent at the SDK level
          // and must match the createIntent the server set (CAPTURE).
          intent: "capture",
          // The PayPal React SDK names the prod env "production"; the
          // REST API + haat's env enum call it "live". Map here so the
          // rest of haat keeps the conventional naming.
          environment: paypalEnv === "live" ? "production" : "sandbox",
        }}
      >
        <PayPalButtons
          style={{ layout: "vertical", color: "gold", shape: "rect", label: "paypal" }}
          // disabled when the cart is empty (view check above already
          // narrowed) — the button row collapses to a disabled state.
          disabled={view.bundles.length === 0}
          createOrder={async () => {
            if (!validate()) {
              throw new Error("Address form invalid.");
            }
            const parsed = checkoutSchema.safeParse(values);
            if (!parsed.success) throw new Error("Checkout form invalid.");
            // Lines + code only; the server computes the amount PayPal is
            // asked to collect (lib/checkout/paypal-actions.ts).
            const result = await createPayPalOrder({
              checkout: parsed.data,
              lines: checkoutLinesFrom(items),
              discountCode,
              currency: payCurrency,
            });
            if (!result.ok) {
              toast.error(result.message);
              throw new Error(result.message);
            }
            return result.orderId;
          }}
          onApprove={async (data) => {
            const captured = await capturePayPalOrder({ orderId: data.orderID });
            if (!captured.ok) {
              toast.error(captured.message);
              return;
            }
            const parsed = checkoutSchema.safeParse(values);
            if (!parsed.success) return;
            const orderResult = await bookOrder({
              paymentIntentId: captured.paymentIntentId,
              paymentProvider: "paypal",
              buyerCountry: parsed.data.shipTo.country,
              buyerCurrency: payCurrency,
              buyerEmail: parsed.data.contact.email,
              buyerPhone: parsed.data.contact.phone || undefined,
              shipTo: parsed.data.shipTo,
              discountCode,
              lines: checkoutLinesFrom(items),
            });
            if (!orderResult.ok) {
              toast.error(orderResult.message);
              return;
            }
            onPlaced(orderResult.orderNumber, orderResult.trackingPath);
          }}
          onError={(err) => {
            // PayPal surfaces SDK errors here; usually network/script
            // load failures. We toast + leave the button mounted so
            // the buyer can retry.
            const message = err instanceof Error ? err.message : "PayPal hit an error.";
            toast.error(message);
          }}
          onCancel={() => {
            // Quiet dismiss — matches Stripe / Razorpay cancel-without-pay.
          }}
        />
      </PayPalScriptProvider>
      <p className="text-caption text-stone leading-relaxed">
        Pay {totalLabel} via PayPal — your card details never touch haat servers. Payment is held in
        escrow until you confirm delivery.
        {payCurrency !== view.currency
          ? ` PayPal charges this in ${payCurrency}, converted at checkout.`
          : null}
      </p>
    </div>
  );
}
