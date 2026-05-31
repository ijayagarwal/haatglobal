"use client";

/**
 * <PaymentForm /> — Build Spec §B-04 + §15 payment surface.
 *
 * Top row: wallets (Apple Pay / Google Pay / PayPal) — disabled UI today
 * with an honest "Wallets light up with Razorpay International (P4)" note.
 * Hidden-feature shame is real; the row stays visible so the buyer sees
 * the roadmap.
 *
 * Below: card form. Holder name, number, expiry, CVC, billing postal.
 * Format-only validation here; Luhn + decline reasons come back from the
 * mock provider (or the real PSP later) — so test cards (4242…, 4000…)
 * work for QA without forcing them through Luhn first.
 *
 * Number input formats as the buyer types (groups of 4) and limits to 19
 * digits. Expiry takes MM/YY with a slash inserted automatically; CVC
 * accepts 3-4 digits. All values are stripped to canonical form before
 * we hand them to the parent's submit handler — what the parent receives
 * is what the schema expects.
 */

import { CreditCard as CreditCardIcon, Wallet } from "@phosphor-icons/react";
import { useState } from "react";

export type CardFormValues = {
  holderName: string;
  cardNumber: string; // raw digits, no spaces
  expiry: string; // MM/YY
  cvc: string;
  postalCode: string;
};

export function PaymentForm({
  values,
  errors,
  onChange,
  showErrors,
  prefillPostalCode,
}: {
  values: CardFormValues;
  errors: Partial<Record<string, string>>;
  onChange: (next: CardFormValues) => void;
  showErrors: boolean;
  /** From the address form's postal — saves the buyer retyping. */
  prefillPostalCode?: string;
}) {
  const [usePrefill, setUsePrefill] = useState(true);
  const effectivePostal = usePrefill && prefillPostalCode ? prefillPostalCode : values.postalCode;

  function set<K extends keyof CardFormValues>(field: K, value: CardFormValues[K]) {
    onChange({ ...values, [field]: value });
  }

  return (
    <div className="flex flex-col gap-6">
      <WalletRow />

      <div className="border-mist text-caption text-stone flex items-center gap-3 before:bg-mist after:bg-mist before:h-px before:flex-1 after:h-px after:flex-1">
        OR PAY WITH CARD
      </div>

      <div className="grid gap-4 sm:grid-cols-6">
        <Field
          label="Name on card"
          id="holderName"
          autoComplete="cc-name"
          className="sm:col-span-6"
          value={values.holderName}
          error={showErrors ? errors.holderName : undefined}
          onChange={(v) => set("holderName", v)}
        />

        <Field
          label="Card number"
          id="cardNumber"
          autoComplete="cc-number"
          inputMode="numeric"
          icon={<CreditCardIcon size={16} weight="light" className="text-stone" aria-hidden />}
          className="sm:col-span-6"
          value={formatCardNumber(values.cardNumber)}
          error={showErrors ? errors.cardNumber : undefined}
          onChange={(v) => set("cardNumber", v.replace(/[^0-9]/g, "").slice(0, 19))}
          placeholder="4242 4242 4242 4242"
        />

        <Field
          label="Expiry (MM/YY)"
          id="expiry"
          autoComplete="cc-exp"
          inputMode="numeric"
          className="sm:col-span-2"
          value={values.expiry}
          error={showErrors ? errors.expiry : undefined}
          onChange={(v) => set("expiry", formatExpiry(v))}
          placeholder="08/29"
        />
        <Field
          label="CVC"
          id="cvc"
          autoComplete="cc-csc"
          inputMode="numeric"
          className="sm:col-span-2"
          value={values.cvc}
          error={showErrors ? errors.cvc : undefined}
          onChange={(v) => set("cvc", v.replace(/[^0-9]/g, "").slice(0, 4))}
          placeholder="123"
        />
        <Field
          label="Billing postal / ZIP"
          id="postalCode"
          autoComplete="cc-postal-code"
          className="sm:col-span-2"
          value={effectivePostal}
          error={showErrors ? errors.postalCode : undefined}
          onChange={(v) => {
            setUsePrefill(false);
            set("postalCode", v);
          }}
        />
      </div>

      <p className="text-caption text-stone">
        Try <span className="font-mono">4242 4242 4242 4242</span> for a successful test payment, or{" "}
        <span className="font-mono">4000 0000 0000 0002</span> for a decline. These are mock cards —
        no card is ever charged in this build.
      </p>
    </div>
  );
}

function WalletRow() {
  // Phosphor doesn't ship per-brand pay marks (Apple/Google/PayPal). Once
  // the real PSP swap lands (P4) we'll inline brand SVGs from the
  // providers' press kits; until then a single Wallet glyph + a label
  // each keeps the row honest without inviting trademark drift.
  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        <WalletButton label="Apple Pay" />
        <WalletButton label="Google Pay" />
        <WalletButton label="PayPal" />
      </div>
      <p className="text-caption text-stone mt-2">
        Apple Pay + Google Pay surface inside the active provider on supported devices (Stripe
        Payment Element, Razorpay Checkout, PayPal Smart Button). The haat-side wallet row stays
        disabled under the mock provider.
      </p>
    </div>
  );
}

function WalletButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      disabled
      aria-label={`Pay with ${label} (coming soon)`}
      className="border-mist bg-paper text-stone/60 rounded-card flex h-12 cursor-not-allowed items-center justify-center gap-2 border"
    >
      <Wallet size={18} weight="light" aria-hidden />
      <span className="text-body-sm">{label}</span>
    </button>
  );
}

function Field({
  label,
  id,
  value,
  onChange,
  error,
  className,
  type = "text",
  autoComplete,
  inputMode,
  icon,
  placeholder,
}: {
  label: string;
  id: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  className?: string;
  type?: "text";
  autoComplete?: string;
  inputMode?: "text" | "numeric";
  icon?: React.ReactNode;
  placeholder?: string;
}) {
  const errId = `${id}-error`;
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <label htmlFor={id} className="text-label text-stone uppercase tracking-[1.5px]">
        {label}
      </label>
      <div className="relative">
        {icon && <div className="absolute end-3 top-1/2 -translate-y-1/2">{icon}</div>}
        <input
          id={id}
          type={type}
          autoComplete={autoComplete}
          inputMode={inputMode}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          className={`border-mist bg-paper text-body h-11 w-full rounded-xs border px-3 ${
            icon ? "pe-10" : ""
          } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder ${
            error ? "border-madder" : ""
          }`}
        />
      </div>
      {error && (
        <p id={errId} className="text-caption text-madder">
          {error}
        </p>
      )}
    </div>
  );
}

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "").slice(0, 19);
  return digits.replace(/(.{4})/g, "$1 ").trim();
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}
