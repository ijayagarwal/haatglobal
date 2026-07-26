"use client";

/**
 * <TicketFollowUpForm /> — the customer's reply box on their own ticket.
 *
 * Before this, the conversation was one-way: only admins could post to a
 * thread, so a customer whose answer didn't land had nowhere to say so.
 *
 * Clears the textarea on success and keeps the last result visible so the
 * send is acknowledged even though the new message appears in the thread
 * above after revalidation.
 */

import { useActionState, useEffect, useRef } from "react";
import { type FollowUpState, postTicketFollowUp } from "@/lib/help/ticket-actions";

const INITIAL: FollowUpState = { ok: false };

export function TicketFollowUpForm({ ticketId }: { ticketId: string }) {
  const [state, action, isPending] = useActionState(postTicketFollowUp, INITIAL);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // React keeps uncontrolled field values across a Server Action round-trip,
  // so a successful send has to clear the box explicitly.
  useEffect(() => {
    if (state.ok && bodyRef.current) bodyRef.current.value = "";
  }, [state.ok]);

  return (
    <form action={action} className="border-mist bg-paper rounded-card border p-5">
      <input type="hidden" name="ticketId" value={ticketId} />
      <label className="block">
        <span className="text-label text-stone mb-2 block uppercase tracking-[1.5px]">
          Write back
        </span>
        <textarea
          ref={bodyRef}
          name="body"
          required
          minLength={2}
          maxLength={8_000}
          rows={5}
          placeholder="Anything to add, or did that not quite solve it?"
          className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-60 rounded-xs px-5 py-2.5 text-body-sm font-medium transition-colors"
        >
          {isPending ? "Sending…" : "Send reply"}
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
      <p className="text-caption text-stone mt-3">
        Replying reopens the ticket, so it goes back to the top of our queue.
      </p>
    </form>
  );
}
