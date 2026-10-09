"use client";

/**
 * Set your resale price for one piece. Prices are typed in the reseller's
 * own currency; the live panel shows exactly what one sale earns them —
 * their margin plus the commission — before they save. The server re-checks
 * everything (floor = haat's price, ceiling = the programme cap).
 */

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { toast } from "@/components/ui/Toaster";
import { type AmbassadorFormState, saveResaleLink } from "@/lib/ambassadors/actions";
import { formatCurrency } from "@/lib/i18n/format";

export function ResaleForm({
  productId,
  currency,
  listMinor,
  commissionMinor,
  maxMarginMinor,
  initialSellingMinor,
  initialNote,
}: {
  productId: string;
  currency: string;
  /** haat's price in `currency` minor units. */
  listMinor: number;
  /** Commission per sale in `currency` minor units. */
  commissionMinor: number;
  /** Largest allowed margin in `currency` minor units. */
  maxMarginMinor: number;
  initialSellingMinor: number;
  initialNote: string;
}) {
  const [state, action] = useActionState<AmbassadorFormState, FormData>(saveResaleLink, null);
  const [selling, setSelling] = useState((initialSellingMinor / 100).toFixed(2));

  useEffect(() => {
    if (state?.ok && state.message) toast.success(state.message);
  }, [state]);

  const sellingMinor = Math.round((Number(selling) || 0) * 100);
  const margin = sellingMinor - listMinor;
  const fmt = (n: number) => formatCurrency(n, currency, { fromMinor: true });
  const tooLow = margin < 0;
  const tooHigh = margin > maxMarginMinor;

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="currency" value={currency} />

      <div>
        <Label htmlFor="sellingPrice" required>
          Your selling price ({currency})
        </Label>
        <Input
          id="sellingPrice"
          name="sellingPrice"
          type="number"
          inputMode="decimal"
          step="0.01"
          min={(listMinor / 100).toFixed(2)}
          value={selling}
          onChange={(e) => setSelling(e.target.value)}
          className="font-mono"
        />
        <FieldError message={state?.fieldErrors?.sellingPrice} />
        <p className="text-caption text-stone mt-1">
          haat's price is {fmt(listMinor)}. You can sell for up to {fmt(listMinor + maxMarginMinor)}
          .
        </p>
      </div>

      <dl className="border-mist bg-bone-d/40 text-body-sm grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-xs border p-4">
        <dt className="text-stone">Your margin</dt>
        <dd className={`tabular-nums ${tooLow || tooHigh ? "text-brick" : "text-ink"}`}>
          {fmt(Math.max(0, margin))}
        </dd>
        <dt className="text-stone">Your commission</dt>
        <dd className="text-ink tabular-nums">{fmt(commissionMinor)}</dd>
        <dt className="text-ink border-mist border-t pt-1 font-medium">You earn per sale</dt>
        <dd className="text-sage border-mist border-t pt-1 font-medium tabular-nums">
          {fmt(Math.max(0, Math.min(margin, maxMarginMinor)) + commissionMinor)}
        </dd>
      </dl>
      {tooLow && <p className="text-brick text-caption">Set at least haat's price.</p>}
      {tooHigh && (
        <p className="text-brick text-caption">That's above the ceiling for this piece.</p>
      )}

      <div>
        <Label htmlFor="note">A line for your buyer (optional)</Label>
        <Input
          id="note"
          name="note"
          defaultValue={initialNote}
          maxLength={240}
          placeholder="e.g. Hand-picked for the winter — the colours are even richer in person."
        />
        <p className="text-caption text-stone mt-1">Shown on your resale page with your name.</p>
      </div>

      {state && !state.ok && state.message && !state.fieldErrors && (
        <p role="alert" className="text-brick text-body-sm">
          {state.message}
        </p>
      )}

      <SaveButton disabled={tooLow || tooHigh} />
    </form>
  );
}

function SaveButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <div>
      <Button type="submit" disabled={pending || disabled}>
        {pending ? "Saving…" : "Save resale price"}
      </Button>
    </div>
  );
}
