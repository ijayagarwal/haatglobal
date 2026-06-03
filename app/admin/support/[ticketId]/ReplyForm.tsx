"use client";

import { useActionState } from "react";
import { type AdminTicketActionState, postTicketMessage } from "@/lib/help/ticket-actions";

export function ReplyForm({ ticketId }: { ticketId: string }) {
  const [state, action, pending] = useActionState<AdminTicketActionState | undefined, FormData>(
    postTicketMessage,
    undefined,
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="ticketId" value={ticketId} />
      <textarea
        name="body"
        required
        minLength={2}
        maxLength={8_000}
        rows={6}
        placeholder="Write the reply — plain text. Keep it short + actionable."
        className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center rounded-card px-4 py-2 font-medium transition-colors"
        >
          {pending ? "Sending…" : "Send reply"}
        </button>
        {state?.message && (
          <p
            className={`text-body-sm ${state.ok ? "text-sage" : "text-madder"}`}
            role={state.ok ? "status" : "alert"}
          >
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
