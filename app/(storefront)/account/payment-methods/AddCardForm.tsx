"use client";

import { useActionState } from "react";
import { type AttachPaymentMethodState, attachPaymentMethod } from "@/lib/buyer/payment-methods";

const yearOptions = (() => {
  const year = new Date().getFullYear();
  return Array.from({ length: 12 }, (_, i) => year + i);
})();

export function AddCardForm() {
  const [state, action, pending] = useActionState<AttachPaymentMethodState | undefined, FormData>(
    attachPaymentMethod,
    undefined,
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="text-body-sm text-stone">
        Card number
        <input
          type="text"
          name="cardNumber"
          required
          inputMode="numeric"
          autoComplete="cc-number"
          placeholder="4242 4242 4242 4242"
          className="border-mist bg-paper focus:border-ink text-body mt-1 w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <div className="grid grid-cols-3 gap-3">
        <label className="text-body-sm text-stone">
          Month
          <select
            name="expMonth"
            required
            className="border-mist bg-paper focus:border-ink text-body mt-1 w-full rounded-card border px-3 py-2 outline-none"
          >
            <option value="">--</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {String(m).padStart(2, "0")}
              </option>
            ))}
          </select>
        </label>
        <label className="text-body-sm text-stone">
          Year
          <select
            name="expYear"
            required
            className="border-mist bg-paper focus:border-ink text-body mt-1 w-full rounded-card border px-3 py-2 outline-none"
          >
            <option value="">--</option>
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label className="text-body-sm text-stone">
          CVC
          <input
            type="text"
            name="cvc"
            required
            inputMode="numeric"
            autoComplete="cc-csc"
            maxLength={4}
            placeholder="123"
            className="border-mist bg-paper focus:border-ink text-body mt-1 w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
      </div>

      <label className="text-body-sm text-stone">
        Name on card
        <input
          type="text"
          name="holderName"
          required
          autoComplete="cc-name"
          className="border-mist bg-paper focus:border-ink text-body mt-1 w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <label className="text-body-sm text-stone">
        Billing postal code
        <input
          type="text"
          name="postalCode"
          required
          autoComplete="postal-code"
          className="border-mist bg-paper focus:border-ink text-body mt-1 w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <label className="text-body-sm text-ink flex items-center gap-2">
        <input type="checkbox" name="setAsDefault" defaultChecked className="accent-ink" />
        Use as default
      </label>

      <button
        type="submit"
        disabled={pending}
        className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 mt-2 inline-flex items-center justify-center self-start rounded-card px-5 py-2.5 text-body-sm font-medium transition-colors"
      >
        {pending ? "Saving…" : "Save card"}
      </button>

      {state?.message && (
        <p
          className={`text-body-sm ${state.ok ? "text-sage" : "text-madder"}`}
          role={state.ok ? "status" : "alert"}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
