"use client";

/**
 * <CategoryDemandSummary /> — admin button that runs the AI summary of
 * category votes + suggestions on demand and renders the result.
 */

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import {
  type DemandSummaryResult,
  summarizeCategoryDemand,
} from "@/lib/category-requests/summarize";

export function CategoryDemandSummary() {
  const [result, setResult] = useState<DemandSummaryResult | null>(null);
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      setResult(await summarizeCategoryDemand());
    });
  }

  return (
    <div className="border-mist bg-bone-d/40 rounded-card border p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-serif text-h4 text-ink">AI summary</h2>
        <Button onClick={run} isLoading={pending} variant="secondary" size="sm">
          {result?.ok ? "Re-summarise" : "Summarise with AI"}
        </Button>
      </div>

      {!result && (
        <p className="text-body-sm text-stone mt-3 leading-relaxed">
          Distil the votes + suggestions into the top things buyers want us to stock next.
        </p>
      )}

      {result &&
        (result.ok ? (
          <div className="mt-4">
            <p className="text-body text-ink leading-relaxed">{result.summary}</p>
            {result.topRequests.length > 0 && (
              <ul className="text-body-sm text-stone marker:text-stone/60 mt-3 flex list-disc flex-col gap-1 ps-5">
                {result.topRequests.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <p className="text-body-sm text-stone mt-3">{result.message}</p>
        ))}
    </div>
  );
}
