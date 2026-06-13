"use client";

import { useActionState } from "react";
import { type AdvanceShipmentState, advanceShipmentStatus } from "@/lib/seller/advance-shipment";

/**
 * Manual shipment-advance button (mock/test logistics only). Drives the
 * bundle packed → shipped → delivered when no real carrier webhook is
 * posting status. Inline confirmation, no page reload.
 */
export function AdvanceShipmentForm({
  shipmentId,
  target,
  label,
  pendingLabel,
}: {
  shipmentId: string;
  target: "shipped" | "delivered";
  label: string;
  pendingLabel: string;
}) {
  const [state, formAction, pending] = useActionState<AdvanceShipmentState | undefined, FormData>(
    advanceShipmentStatus.bind(null, shipmentId, target),
    undefined,
  );

  return (
    <form action={formAction} className="mt-2 flex flex-col gap-2">
      <button
        type="submit"
        disabled={pending}
        className="border-ink text-ink hover:bg-bone-d disabled:opacity-50 inline-flex items-center justify-center rounded border px-4 py-2 font-medium transition-colors"
      >
        {pending ? pendingLabel : label}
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
