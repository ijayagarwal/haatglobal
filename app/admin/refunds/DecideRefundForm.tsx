"use client";

import { useActionState, useState } from "react";
import { type AdminDecideState, decideRefundRequest } from "@/lib/admin/refund-decide";

type Decision = "approve" | "deny" | "split";

/**
 * Admin refund-decide form — Plan P4.C063.
 *
 * Three decisions in one form: approve / deny / split. The split
 * input field only renders when split is selected. Note is required
 * (≥4 chars) so the decision rationale always lands in the audit log.
 */
export function DecideRefundForm({
  refundRequestId,
  lineAmountMinor,
  currency,
}: {
  refundRequestId: string;
  lineAmountMinor: number;
  currency: string;
}) {
  const [decision, setDecision] = useState<Decision>("approve");
  const [state, action, pending] = useActionState<AdminDecideState | undefined, FormData>(
    decideRefundRequest,
    undefined,
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="refundRequestId" value={refundRequestId} />

      <fieldset>
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Decision</legend>
        <div className="flex flex-wrap gap-2">
          {(["approve", "deny", "split"] as Decision[]).map((d) => (
            <label
              key={d}
              className={`cursor-pointer rounded-card border px-3 py-1.5 text-body-sm transition-colors ${
                decision === d
                  ? "border-ink bg-ink text-paper"
                  : "border-mist text-ink hover:border-stone"
              }`}
            >
              <input
                type="radio"
                name="decision"
                value={d}
                checked={decision === d}
                onChange={() => setDecision(d)}
                className="sr-only"
              />
              {d.charAt(0).toUpperCase() + d.slice(1)}
            </label>
          ))}
        </div>
      </fieldset>

      {decision === "split" && (
        <label className="flex flex-col gap-1 text-body-sm">
          <span className="text-stone">
            Split amount in minor units (max {lineAmountMinor} {currency})
          </span>
          <input
            type="number"
            name="splitAmountMinor"
            min={1}
            max={lineAmountMinor}
            required
            className="border-mist bg-paper focus:border-ink rounded-card border px-3 py-2 outline-none"
          />
        </label>
      )}

      <label className="flex flex-col gap-1 text-body-sm">
        <span className="text-stone">Decision rationale (logged + emailed)</span>
        <textarea
          name="decisionNote"
          required
          minLength={4}
          maxLength={2_000}
          rows={2}
          className="border-mist bg-paper focus:border-ink rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <button
        type="submit"
        disabled={pending}
        className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center self-start rounded-card px-4 py-2 text-body-sm font-medium transition-colors"
      >
        {pending ? "Recording…" : "Record decision"}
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
