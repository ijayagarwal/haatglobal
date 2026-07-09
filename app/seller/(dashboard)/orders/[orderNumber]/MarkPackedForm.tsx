"use client";

import { useActionState, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { type MarkPackedState, markShipmentPacked } from "@/lib/seller/mark-packed";
import { prettyCarrier, SELLER_CARRIERS } from "@/lib/seller/mark-packed-pure";

/**
 * Pack + tracking entry. The seller books their own courier, then types
 * the tracking ID (AWB) from the receipt here — that one step marks the
 * bundle packed, saves the tracking, and emails the buyer.
 *
 * Both fields are controlled: React 19 auto-resets uncontrolled fields
 * when a form action settles, which would wipe the seller's courier pick
 * and typed AWB on every server-side rejection (format error, collision).
 */
export function MarkPackedForm({ shipmentId }: { shipmentId: string }) {
  const [state, formAction, pending] = useActionState<MarkPackedState | undefined, FormData>(
    markShipmentPacked.bind(null, shipmentId),
    undefined,
  );
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <div>
        <Label htmlFor={`carrier-${shipmentId}`} required>
          Courier
        </Label>
        <select
          id={`carrier-${shipmentId}`}
          name="carrier"
          required
          value={carrier}
          onChange={(e) => setCarrier(e.target.value)}
          className="border-mist bg-paper text-ink focus:border-ink h-12 w-full rounded-input border px-3 text-[15px] outline-none"
        >
          <option value="" disabled>
            Pick your courier
          </option>
          {SELLER_CARRIERS.map((c) => (
            <option key={c} value={c}>
              {prettyCarrier(c)}
            </option>
          ))}
        </select>
      </div>

      <div>
        <Label htmlFor={`tracking-${shipmentId}`} required>
          Tracking ID
        </Label>
        <Input
          id={`tracking-${shipmentId}`}
          name="trackingNumber"
          placeholder="From the courier receipt, e.g. 7798339175"
          autoComplete="off"
          required
          value={trackingNumber}
          onChange={(e) => setTrackingNumber(e.target.value)}
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center rounded px-4 py-2 font-medium transition-colors"
      >
        {pending ? "Saving…" : "Save tracking & mark packed"}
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
