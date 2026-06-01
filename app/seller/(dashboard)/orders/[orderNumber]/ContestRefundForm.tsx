"use client";

import { useActionState } from "react";
import { type ContestRefundState, contestRefundRequest } from "@/lib/refunds/contest";

/**
 * Client form for the seller refund contest — Plan P4.C061.
 *
 * Required note + submit. On success, the parent surface revalidates
 * and the refund card flips to "Under admin review".
 */
export function ContestRefundForm({ refundRequestId }: { refundRequestId: string }) {
  const [state, action, pending] = useActionState<ContestRefundState | undefined, FormData>(
    contestRefundRequest,
    undefined,
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="refundRequestId" value={refundRequestId} />
      <label htmlFor={`contestNote-${refundRequestId}`} className="text-body-sm text-stone">
        Your side of the story
      </label>
      <textarea
        id={`contestNote-${refundRequestId}`}
        name="contestNote"
        required
        minLength={10}
        maxLength={2_000}
        rows={3}
        placeholder="What did the buyer get wrong? Photos welcome via the dashboard later."
        className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-3 py-2 outline-none"
      />
      <button
        type="submit"
        disabled={pending}
        className="border-ink text-ink hover:bg-ink hover:text-paper disabled:opacity-50 inline-flex items-center justify-center self-start rounded-card border px-4 py-2 text-body-sm font-medium transition-colors"
      >
        {pending ? "Filing…" : "Contest this refund"}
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
