"use client";

/**
 * <ProposalReviewCard /> — approve or reject one seller taxonomy proposal.
 *
 * The admin can correct the seller's wording before it goes live (sellers
 * type "kurtas for men", we want "Men's kurtas"); the slug is derived from
 * whatever label is submitted, so the preview updates as they type.
 *
 * Rejection demands a reason — the seller is shown it, and a silent "no"
 * teaches them nothing about what to try instead.
 */

import { useActionState, useState } from "react";
import {
  type ProposalActionState,
  reviewCategoryProposal,
} from "@/lib/categories/proposal-actions";
import { slugifyLabel } from "@/lib/categories/proposal-schemas";

const INITIAL: ProposalActionState = { ok: false };

export type ReviewableProposal = {
  id: string;
  proposedLabel: string;
  note: string | null;
  kind: "category" | "subcategory";
  categoryName: string | null;
  categorySlug: string | null;
  sellerName: string | null;
  waitingProducts: number;
  createdAt: string;
  /** Curated shelves already in this category — the duplicate check by eye. */
  existingShelves: string[];
};

export function ProposalReviewCard({ proposal }: { proposal: ReviewableProposal }) {
  const [state, action, isPending] = useActionState(reviewCategoryProposal, INITIAL);
  const [label, setLabel] = useState(proposal.proposedLabel);
  const [decision, setDecision] = useState<"approve" | "reject">("approve");

  const slug = slugifyLabel(label);

  if (state.ok) {
    return (
      <div className="border-sage/40 bg-sage/5 rounded-card border p-5">
        <p className="text-body-sm text-ink">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={action} className="border-mist bg-paper rounded-card border p-5">
      <input type="hidden" name="proposalId" value={proposal.id} />
      <input type="hidden" name="decision" value={decision} />

      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-serif text-h4 text-ink">“{proposal.proposedLabel}”</h3>
        <p className="text-caption text-stone">
          {proposal.sellerName ?? "Seller"} · {proposal.createdAt}
        </p>
      </div>

      <p className="text-body-sm text-stone mb-3">
        {proposal.kind === "subcategory" ? (
          <>
            A new shelf under <strong className="text-ink">{proposal.categoryName}</strong>.
          </>
        ) : (
          <>A new top-level category.</>
        )}
        {proposal.waitingProducts > 0 && (
          <>
            {" "}
            <strong className="text-ink">
              {proposal.waitingProducts} listing{proposal.waitingProducts === 1 ? "" : "s"}
            </strong>{" "}
            waiting on this — approving files {proposal.waitingProducts === 1 ? "it" : "them"} under
            the new shelf.
          </>
        )}
      </p>

      {proposal.note && (
        <p className="border-mist bg-bone-d/40 rounded-card text-body-sm text-ink mb-3 border p-3">
          {proposal.note}
        </p>
      )}

      {proposal.existingShelves.length > 0 && (
        <p className="text-caption text-stone mb-4">
          Already in this category: {proposal.existingShelves.join(", ")}
        </p>
      )}

      <label className="mb-3 block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Label buyers see
        </span>
        <input
          name="label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={60}
          className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
        />
        <span className="text-caption text-stone mt-1 block">
          URL: <code className="font-mono">?sub={slug || "—"}</code>
        </span>
        {state.fieldErrors?.label && (
          <span className="text-caption text-madder mt-1 block">{state.fieldErrors.label}</span>
        )}
      </label>

      <label className="mb-4 block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Note to the seller{decision === "reject" && " (required)"}
        </span>
        <textarea
          name="reviewNote"
          rows={2}
          maxLength={500}
          placeholder={
            decision === "reject"
              ? "Why not — e.g. already covered by Dupattas & stoles."
              : "Optional."
          }
          className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
        />
        {state.fieldErrors?.reviewNote && (
          <span className="text-caption text-madder mt-1 block">
            {state.fieldErrors.reviewNote}
          </span>
        )}
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          onClick={() => setDecision("approve")}
          disabled={isPending || slug.length < 2}
          className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 rounded-xs px-4 py-2 text-body-sm font-medium transition-colors"
        >
          {isPending && decision === "approve" ? "Approving…" : "Approve"}
        </button>
        <button
          type="submit"
          onClick={() => setDecision("reject")}
          disabled={isPending}
          className="border-mist text-stone hover:border-ink hover:text-ink disabled:opacity-50 rounded-xs border px-4 py-2 text-body-sm transition-colors"
        >
          {isPending && decision === "reject" ? "Rejecting…" : "Reject"}
        </button>
        {state.message && !state.ok && (
          <p role="alert" className="text-body-sm text-madder">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
