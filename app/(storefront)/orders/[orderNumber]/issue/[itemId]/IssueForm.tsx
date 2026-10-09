"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { type SubmitRefundState, submitRefundRequest } from "@/lib/refunds/actions";
import { REFUND_REASON_LABELS, REFUND_REASONS, type RefundReason } from "@/lib/refunds/types";

/**
 * Client form for the Smart Returns submit flow — Plan P4.C057.
 *
 * Reason radio (with the "Something else" → note-required nudge),
 * optional photo URLs (the buyer pastes public URLs for MVP — direct-
 * upload UI is BACKLOG so we can ship the auto-router today), and a
 * submit that surfaces the routing resolution inline.
 */
export function IssueForm({
  orderNumber,
  orderItemId,
  accessKey = null,
  trackingHref,
}: {
  orderNumber: string;
  orderItemId: string;
  /** The order's access key when a guest opened it from their email. */
  accessKey?: string | null;
  trackingHref: string;
}) {
  const [reason, setReason] = useState<RefundReason | "">("");
  const [state, action, pending] = useActionState<SubmitRefundState | undefined, FormData>(
    submitRefundRequest,
    undefined,
  );

  // Once the request is filed + resolved, render the outcome card.
  if (state?.ok) {
    return (
      <div className="border-sage bg-sage-l/40 rounded-card border p-6">
        <p className="text-label text-sage mb-2 uppercase tracking-[1.5px]">
          {state.resolution === "awaiting_review" ? "Filed" : "Resolved"}
        </p>
        <h2 className="font-serif text-h3 text-ink">{outcomeHeadline(state.resolution)}</h2>
        <p className="text-body text-ink/80 mt-3">{state.message}</p>
        <Link
          href={trackingHref}
          className="text-body-sm text-ink mt-6 inline-block underline-offset-4 hover:underline"
        >
          Back to order →
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-6">
      <input type="hidden" name="orderNumber" value={orderNumber} />
      <input type="hidden" name="orderItemId" value={orderItemId} />
      {accessKey && <input type="hidden" name="k" value={accessKey} />}

      <fieldset>
        <legend className="text-label text-ink mb-3 block font-medium uppercase tracking-[1.5px]">
          What's the issue?
        </legend>
        <div className="flex flex-col gap-2">
          {REFUND_REASONS.map((r) => (
            <label
              key={r}
              className={`flex cursor-pointer items-center gap-3 rounded-card border p-3 transition-colors ${
                reason === r ? "border-ink bg-bone-d/50" : "border-mist bg-paper hover:border-stone"
              }`}
            >
              <input
                type="radio"
                name="reason"
                value={r}
                checked={reason === r}
                onChange={() => setReason(r)}
                required
                className="accent-ink"
              />
              <span className="text-body">{REFUND_REASON_LABELS[r]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label
          htmlFor="note"
          className="text-label text-ink mb-2 block font-medium uppercase tracking-[1.5px]"
        >
          A few words for our team
          {reason === "other" && <span className="text-madder ms-1">*</span>}
        </label>
        <textarea
          id="note"
          name="note"
          required={reason === "other"}
          rows={4}
          maxLength={2_000}
          placeholder="What happened? The more detail you share, the faster we can resolve."
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-4 py-3 outline-none"
        />
      </div>

      {(reason === "damaged_in_transit" || reason === "wrong_item") && (
        <details className="border-mist bg-bone-d/40 rounded-card border p-4">
          <summary className="text-body-sm text-ink cursor-pointer font-medium">
            Add photos (recommended)
          </summary>
          <p className="text-caption text-stone mt-3">
            Photos help us resolve damage + mismatched-item claims faster. Paste public image URLs
            below — direct upload from your phone arrives soon.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {[0, 1, 2, 3].map((i) => (
              <input
                key={i}
                type="url"
                name="photoUrls"
                placeholder="https://…"
                className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-3 py-2 outline-none"
              />
            ))}
          </div>
        </details>
      )}

      {state && !state.ok && state.message && (
        <p className="text-madder text-body-sm" role="alert">
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending || !reason}
        className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center rounded-card px-6 py-3 font-medium transition-colors"
      >
        {pending ? "Filing…" : "File the request"}
      </button>
      <p className="text-caption text-stone -mt-3">
        Most requests are resolved in seconds. High-value returns get a return label by email within
        one business day.
      </p>
    </form>
  );
}

function outcomeHeadline(resolution: SubmitRefundState["resolution"] | undefined): string {
  switch (resolution) {
    case "keep_it_refund":
      return "Refund on its way.";
    case "partial_refund":
      return "Partial refund approved.";
    case "full_refund_return":
      return "Return label coming by email.";
    default:
      return "We're on it.";
  }
}
