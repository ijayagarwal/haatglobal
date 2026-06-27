"use client";

/**
 * <BuyerKindPrompt /> — one-time banner asking a signed-in buyer whether
 * they shop as an individual or a business. Most buyers sign in (not up), so
 * we never collected this; the gate renders this only when buyerKindChosenAt
 * is null. On answer it sets the kind + dismisses.
 */

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setBuyerKind } from "@/lib/buyer/buyer-kind-actions";

export function BuyerKindPrompt() {
  const [pending, start] = useTransition();
  const router = useRouter();

  function choose(kind: "individual" | "business") {
    start(async () => {
      await setBuyerKind(kind);
      router.refresh();
    });
  }

  return (
    <div className="bg-bone-d border-mist border-b">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-6 py-3 md:px-8">
        <p className="text-body-sm text-ink">
          Quick one — are you shopping for yourself, or for a business?
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => choose("individual")}
            disabled={pending}
            className="border-ink/20 text-ink hover:bg-ink hover:text-paper hover:border-ink rounded-pill border px-4 py-1.5 text-body-sm font-medium transition-colors disabled:opacity-60"
          >
            For myself
          </button>
          <button
            type="button"
            onClick={() => choose("business")}
            disabled={pending}
            className="border-ink/20 text-ink hover:bg-ink hover:text-paper hover:border-ink rounded-pill border px-4 py-1.5 text-body-sm font-medium transition-colors disabled:opacity-60"
          >
            For a business
          </button>
        </div>
      </div>
    </div>
  );
}
