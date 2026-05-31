import { LockKey } from "@phosphor-icons/react/dist/ssr";

/**
 * <RazorpayCheckoutNotice /> — small editorial slot shown in the Payment
 * section when PAYMENT_PROVIDER=razorpay. It explains that the actual
 * payment happens in Razorpay's hosted widget, which the buyer launches
 * from the summary's "Pay {total}" button (desktop) or the sticky
 * MobileCheckoutBar (mobile). Keeps a single primary CTA on the page so
 * the buyer isn't choosing between two equivalent buttons.
 *
 * Server component — no interaction, no state. The actual Razorpay
 * launch lives in CheckoutView's onSubmit.
 */
export function RazorpayCheckoutNotice() {
  return (
    <div className="border-mist bg-paper rounded-card flex items-start gap-3 border p-4">
      <LockKey size={18} weight="regular" className="text-stone mt-0.5 shrink-0" aria-hidden />
      <div className="text-body-sm text-stone leading-relaxed">
        <p className="text-ink mb-1 font-medium">Pay with Razorpay International</p>
        <p>
          Tap "Pay {`{total}`}" in the summary to launch Razorpay's secure widget. You can pay with
          card, UPI, netbanking, or wallet — haat servers never see your card details.
        </p>
      </div>
    </div>
  );
}
