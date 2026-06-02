"use client";

import { useActionState, useState } from "react";
import type { ComplianceItem } from "@/lib/seller/compliance";
import { type ComplianceActionState, markComplianceItem } from "@/lib/seller/compliance-actions";

/**
 * Per-item form. The three self-attested items share this
 * component; AD code adds a single text input.
 */
export function ComplianceItemForm({
  item,
  adCodeCurrent,
}: {
  item: ComplianceItem;
  adCodeCurrent: string | null;
}) {
  const [state, action, pending] = useActionState<ComplianceActionState | undefined, FormData>(
    markComplianceItem,
    undefined,
  );
  const [adCode, setAdCode] = useState<string>(adCodeCurrent ?? "");

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="item" value={item.key} />

      {item.key === "ad_code" && (
        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            AD code
          </span>
          <input
            type="text"
            name="adCode"
            value={adCode}
            onChange={(e) => setAdCode(e.target.value)}
            placeholder="e.g. 6390031-7700300"
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none font-mono"
          />
        </label>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!item.met ? (
          <button
            type="submit"
            name="done"
            value="true"
            disabled={pending}
            className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center rounded-card px-4 py-2 font-medium transition-colors"
          >
            {pending ? "Saving…" : "Mark done"}
          </button>
        ) : (
          <button
            type="submit"
            name="done"
            value="false"
            disabled={pending}
            className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper disabled:opacity-50 inline-flex items-center justify-center rounded-card border px-4 py-2 font-medium transition-colors"
          >
            {pending ? "Clearing…" : "Mark not done"}
          </button>
        )}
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
