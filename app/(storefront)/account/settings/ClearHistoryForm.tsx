"use client";

import { useActionState } from "react";
import { type ClearViewHistoryState, clearViewHistory } from "@/lib/view-history/clear";

export function ClearHistoryForm({ count }: { count: number }) {
  const [state, action, pending] = useActionState<ClearViewHistoryState | undefined, FormData>(
    clearViewHistory,
    undefined,
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <p className="text-body-sm text-stone">
        {count > 0
          ? `${count} ${count === 1 ? "product" : "products"} on file in the trailing 90 days.`
          : "Nothing on file in the trailing 90 days."}
      </p>
      <button
        type="submit"
        disabled={pending || count === 0}
        className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center justify-center self-start rounded-card border px-4 py-2 font-medium transition-colors"
      >
        {pending ? "Clearing…" : "Clear viewing history"}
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
