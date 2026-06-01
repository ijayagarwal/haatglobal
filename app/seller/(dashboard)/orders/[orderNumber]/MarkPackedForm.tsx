"use client";

import { useActionState } from "react";
import { type MarkPackedState, markShipmentPacked } from "@/lib/seller/mark-packed";

/**
 * Client-only wrapper around the markShipmentPacked server action so
 * we can show inline error messaging (or "Already shipped" idempotent
 * confirmation) without a page reload.
 */
export function MarkPackedForm({ shipmentId }: { shipmentId: string }) {
  const [state, formAction, pending] = useActionState<MarkPackedState | undefined, FormData>(
    markShipmentPacked.bind(null, shipmentId),
    undefined,
  );

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <button
        type="submit"
        disabled={pending}
        className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center rounded px-4 py-2 font-medium transition-colors"
      >
        {pending ? "Booking carrier…" : "Mark packed"}
      </button>
      {state && state.message && (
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
