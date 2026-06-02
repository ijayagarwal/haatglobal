"use client";

import { useActionState } from "react";
import {
  type SellerContractActionState,
  signSellerContract,
} from "@/lib/rfq/contract-seller-actions";

export function SellerSignContractForm({ contractId }: { contractId: string }) {
  const [state, action, pending] = useActionState<SellerContractActionState | undefined, FormData>(
    signSellerContract,
    undefined,
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="contractId" value={contractId} />
      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Type your full name to sign
        </span>
        <input
          type="text"
          name="signatureName"
          required
          minLength={2}
          maxLength={120}
          placeholder="e.g. Priya Sharma"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center self-start rounded-card px-4 py-2 font-medium transition-colors"
      >
        {pending ? "Signing…" : "Sign + acknowledge"}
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
