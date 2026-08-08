"use client";

/**
 * <DiscountCodeField /> — enter a promo or referral reward code at checkout.
 *
 * The client only ever holds the CODE and a preview of what it's worth.
 * createOrder re-resolves the amount server-side against the subtotal it's
 * about to charge, so nothing here can manufacture a discount — this is a
 * preview, not the source of truth.
 *
 * Applying is deliberately explicit (a button, not on-blur): silently
 * re-checking as someone types produces a stream of "that isn't valid"
 * against half-typed codes.
 */

import { Check, Tag, X } from "@phosphor-icons/react";
import { useState, useTransition } from "react";
import { previewDiscountCode } from "@/lib/offers/checkout-actions";

export type AppliedDiscount = { code: string; amountMinor: number };

export function DiscountCodeField({
  subtotalMinor,
  currency,
  applied,
  onApplied,
  formatMoney,
}: {
  subtotalMinor: number;
  currency: string;
  applied: AppliedDiscount | null;
  onApplied: (discount: AppliedDiscount | null) => void;
  formatMoney: (minor: number) => string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function apply() {
    const code = draft.trim();
    if (!code) return;
    setError(null);
    startTransition(async () => {
      const res = await previewDiscountCode({ code, subtotalMinor, currency });
      if (!res.ok) {
        setError(res.message);
        onApplied(null);
        return;
      }
      onApplied({ code: res.code, amountMinor: res.amountMinor });
      setDraft("");
      setOpen(false);
    });
  }

  if (applied) {
    return (
      <div className="border-sage/40 bg-sage/5 rounded-xs mt-3 flex items-center justify-between gap-3 border p-3">
        <p className="text-body-sm text-ink inline-flex min-w-0 items-center gap-2">
          <Check size={16} weight="bold" className="text-sage shrink-0" aria-hidden />
          <span className="truncate font-mono font-medium">{applied.code}</span>
          <span className="text-stone shrink-0">−{formatMoney(applied.amountMinor)}</span>
        </p>
        <button
          type="button"
          onClick={() => {
            onApplied(null);
            setError(null);
          }}
          aria-label={`Remove discount code ${applied.code}`}
          className="text-stone hover:text-ink shrink-0 transition-colors"
        >
          <X size={16} weight="bold" aria-hidden />
        </button>
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-body-sm text-ink mt-3 inline-flex items-center gap-1.5 underline-offset-4 hover:underline"
      >
        <Tag size={15} weight="regular" aria-hidden />
        Have a discount or referral code?
      </button>
    );
  }

  return (
    <div className="mt-3">
      <label
        htmlFor="discountCode"
        className="text-label text-stone mb-1 block uppercase tracking-[1.5px]"
      >
        Discount or referral code
      </label>
      <div className="flex gap-2">
        <input
          id="discountCode"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // The whole checkout is not a form, but Enter here should still
            // mean "apply this", not "submit the page".
            if (e.key === "Enter") {
              e.preventDefault();
              apply();
            }
          }}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={32}
          placeholder="WELCOME10"
          className="border-mist bg-paper focus:border-ink text-body-sm h-11 min-w-0 flex-1 rounded-xs border px-3 font-mono uppercase outline-none"
        />
        <button
          type="button"
          onClick={apply}
          disabled={isPending || draft.trim().length === 0}
          className="border-ink text-ink hover:bg-ink hover:text-paper disabled:opacity-50 min-h-11 shrink-0 touch-manipulation rounded-xs border px-4 text-body-sm font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-signature)] active:scale-[0.98]"
        >
          {isPending ? "Checking…" : "Apply"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-caption text-madder mt-1.5">
          {error}
        </p>
      )}
    </div>
  );
}
