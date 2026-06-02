"use client";

import { useActionState, useState } from "react";
import { markMilestone, type SellerContractActionState } from "@/lib/rfq/contract-seller-actions";
import {
  MILESTONE_LABEL,
  MILESTONES,
  type Milestone,
  nextMilestone,
} from "@/lib/rfq/milestone-progression";

/**
 * MilestoneForm — Plan P5.C054.
 *
 * The seller picks the next milestone to post, optionally attaches
 * up to 5 public-URL photos + a plain-text note. The next-up
 * milestone defaults to the canonical order's next unreported
 * step; the seller can override (skip-ahead is allowed).
 */
export function MilestoneForm({
  contractId,
  alreadyReached,
}: {
  contractId: string;
  alreadyReached: Milestone[];
}) {
  const suggested = nextMilestone(alreadyReached);
  const [state, action, pending] = useActionState<SellerContractActionState | undefined, FormData>(
    markMilestone,
    undefined,
  );
  const [photoSlots, setPhotoSlots] = useState<number>(1);

  const available = MILESTONES.filter((m) => !alreadyReached.includes(m));
  if (available.length === 0) return null;

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="contractId" value={contractId} />

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Milestone
        </span>
        <select
          name="milestone"
          required
          defaultValue={suggested ?? available[0]}
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        >
          {available.map((m) => (
            <option key={m} value={m}>
              {MILESTONE_LABEL[m]}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Note <span className="text-stone/60 normal-case">(optional)</span>
        </span>
        <textarea
          name="sellerNote"
          rows={3}
          maxLength={1_000}
          placeholder="e.g. QC inspection complete — 0 defects on the run, packing tomorrow."
          className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <fieldset>
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
          Photos <span className="text-stone/60 normal-case">(public URLs · up to 5)</span>
        </legend>
        <div className="flex flex-col gap-2">
          {Array.from({ length: photoSlots }).map((_, i) => (
            <input
              // biome-ignore lint/suspicious/noArrayIndexKey: positional input slots, never reordered
              key={i}
              type="url"
              name="photos"
              placeholder="https://"
              className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
            />
          ))}
          {photoSlots < 5 && (
            <button
              type="button"
              onClick={() => setPhotoSlots((n) => n + 1)}
              className="text-body-sm text-stone hover:text-ink self-start underline-offset-4 hover:underline"
            >
              + Add another
            </button>
          )}
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={pending}
        className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center self-start rounded-card px-4 py-2 font-medium transition-colors"
      >
        {pending ? "Posting…" : "Post milestone"}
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
