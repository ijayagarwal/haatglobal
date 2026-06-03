"use client";

import { useActionState } from "react";
import { type AdminTicketActionState, setTicketStatus } from "@/lib/help/ticket-actions";

type Status = "open" | "in_progress" | "resolved" | "closed";

export function StatusForm({ ticketId, status }: { ticketId: string; status: Status }) {
  const [state, action, pending] = useActionState<AdminTicketActionState | undefined, FormData>(
    setTicketStatus,
    undefined,
  );

  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="ticketId" value={ticketId} />
      <label className="text-body-sm text-stone flex items-center gap-2">
        Status
        <select
          name="status"
          defaultValue={status}
          className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-2 py-1.5 outline-none"
        >
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="border-mist text-ink text-body-sm hover:border-ink disabled:opacity-50 rounded-card border px-3 py-1.5 transition-colors"
      >
        {pending ? "Saving…" : "Update"}
      </button>
      {state?.message && (
        <p className={`text-body-sm ${state.ok ? "text-sage" : "text-madder"}`}>{state.message}</p>
      )}
    </form>
  );
}
