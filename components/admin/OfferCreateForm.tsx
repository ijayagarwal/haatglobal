"use client";

/**
 * <OfferCreateForm /> — create a discount code.
 *
 * The currency field only appears for a fixed-amount code, because a percent
 * applies in every currency and asking for one would imply otherwise. Fixed
 * amounts are entered in major units (49.00) and converted to minor here, so
 * an admin never has to think in paise.
 */

import { useActionState, useState } from "react";
import { createDiscountCode, type OfferActionState } from "@/lib/offers/admin-actions";

const INITIAL: OfferActionState = { ok: false };

const FIELD =
  "border-mist bg-paper focus:border-ink text-body-sm h-11 w-full rounded-xs border px-3 outline-none";
const LABEL = "text-label text-stone mb-1 block uppercase tracking-[1.5px]";

export function OfferCreateForm() {
  const [state, action, isPending] = useActionState(createDiscountCode, INITIAL);
  const [kind, setKind] = useState<"percent" | "fixed">("percent");

  return (
    <form action={action} className="border-mist bg-paper rounded-card border p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={LABEL}>Code</span>
          <input name="code" required maxLength={32} placeholder="WELCOME10" className={FIELD} />
          <FieldError message={state.fieldErrors?.code} />
        </label>

        <label className="block">
          <span className={LABEL}>Type</span>
          <select
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as "percent" | "fixed")}
            className={FIELD}
          >
            <option value="percent">Percent off</option>
            <option value="fixed">Fixed amount off</option>
          </select>
        </label>

        <label className="block">
          <span className={LABEL}>{kind === "percent" ? "Percent (1–100)" : "Amount (minor)"}</span>
          <input
            name="value"
            type="number"
            required
            min={1}
            max={kind === "percent" ? 100 : undefined}
            placeholder={kind === "percent" ? "10" : "5000"}
            className={FIELD}
          />
          <FieldError message={state.fieldErrors?.value} />
          {kind === "fixed" && (
            <span className="text-caption text-stone mt-1 block">
              Minor units — 5000 means 50.00.
            </span>
          )}
        </label>

        {kind === "fixed" && (
          <label className="block">
            <span className={LABEL}>Currency</span>
            <input name="currency" placeholder="USD" maxLength={3} className={FIELD} />
            <FieldError message={state.fieldErrors?.currency} />
          </label>
        )}

        <label className="block">
          <span className={LABEL}>Minimum subtotal (minor, optional)</span>
          <input name="minSubtotalMinor" type="number" min={0} className={FIELD} />
        </label>

        {kind === "percent" && (
          <label className="block">
            <span className={LABEL}>Max discount (minor, optional)</span>
            <input name="maxDiscountMinor" type="number" min={0} className={FIELD} />
          </label>
        )}

        <label className="block">
          <span className={LABEL}>Total uses (optional)</span>
          <input name="maxRedemptions" type="number" min={0} className={FIELD} />
        </label>

        <label className="block">
          <span className={LABEL}>Uses per buyer</span>
          <input name="perUserLimit" type="number" min={1} defaultValue={1} className={FIELD} />
        </label>

        <label className="block">
          <span className={LABEL}>Starts (optional)</span>
          <input name="startsAt" type="date" className={FIELD} />
        </label>

        <label className="block">
          <span className={LABEL}>Ends (optional)</span>
          <input name="endsAt" type="date" className={FIELD} />
          <FieldError message={state.fieldErrors?.endsAt} />
        </label>
      </div>

      <label className="block mt-4">
        <span className={LABEL}>Note to yourself (optional)</span>
        <input
          name="description"
          maxLength={200}
          placeholder="Launch welcome offer"
          className={FIELD}
        />
      </label>

      <label className="text-body-sm text-ink mt-4 flex cursor-pointer items-start gap-2.5">
        <input type="checkbox" name="newBuyersOnly" className="accent-ink mt-1" />
        <span>
          First order only
          <span className="text-body-sm text-stone block">
            Only buyers with no completed order yet. Abandoned or cancelled orders don't count
            against it.
          </span>
        </span>
      </label>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 rounded-xs px-5 py-2.5 text-body-sm font-medium transition-colors"
        >
          {isPending ? "Creating…" : "Create code"}
        </button>
        {state.message && (
          <p
            role="status"
            className={state.ok ? "text-body-sm text-sage" : "text-body-sm text-madder"}
          >
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <span className="text-caption text-madder mt-1 block">{message}</span>;
}
