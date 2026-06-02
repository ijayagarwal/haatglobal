"use client";

import { useActionState } from "react";
import type { RfqContractPayment } from "@/lib/db/schema";
import { confirmLcDocument, type PaymentActionState } from "@/lib/rfq/payment-actions";
import { aggregatePaymentStatus, type PaymentStatus } from "@/lib/rfq/payment-paths";

/**
 * Seller's read view of the contract payment plan + the LC
 * acknowledgement form when the buyer has uploaded one.
 *
 * Seller-side actions on payments are intentionally minimal —
 * wire confirmation is admin-only; escrow is webhook-driven.
 * Only LC requires the seller to acknowledge.
 */
export function SellerPaymentsSection({ payments }: { payments: RfqContractPayment[] }) {
  if (payments.length === 0) {
    return <p className="text-body-sm text-stone">No payment plan on file.</p>;
  }
  const agg = aggregatePaymentStatus(payments.map((p) => ({ status: p.status as PaymentStatus })));
  const method = payments[0]?.method ?? "escrow";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between">
        <p className="text-body-sm text-stone">
          Method: <span className="text-ink font-medium uppercase">{method}</span>
        </p>
        <StatusPill kind={agg} />
      </div>

      <ul className="flex flex-col gap-4">
        {payments.map((p) => (
          <li key={p.id} className="border-mist rounded-card border p-4">
            <header className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-serif text-h4">
                {p.role === "full"
                  ? "Full payment"
                  : p.role === "deposit"
                    ? `${p.percent}% deposit`
                    : `${p.percent}% pre-shipment`}
              </p>
              <p className="font-serif text-h4">${(p.amountUsdMinor / 100).toFixed(2)}</p>
            </header>
            <p className="text-caption text-stone mb-2">
              {labelForStatus(p.status as PaymentStatus)}
            </p>

            {p.method === "wire" && p.bankWireUtrRef && (
              <p className="text-body-sm text-stone">
                Buyer UTR: <span className="text-ink font-mono">{p.bankWireUtrRef}</span>
              </p>
            )}
            {p.method === "lc" && p.lcDocumentUrl && (
              <p className="text-body-sm text-stone">
                LC document:{" "}
                <a
                  href={p.lcDocumentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-indigo underline-offset-2 hover:underline"
                >
                  open
                </a>
              </p>
            )}

            {p.method === "lc" && p.status === "submitted" && p.lcDocumentUrl && (
              <LcConfirmForm paymentId={p.id} />
            )}
            {p.method === "lc" && p.status === "pending" && (
              <p className="text-body-sm text-stone mt-2">
                Buyer hasn't uploaded the LC yet — they'll see a prompt on their contract page.
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function LcConfirmForm({ paymentId }: { paymentId: string }) {
  const [state, action, pending] = useActionState<PaymentActionState | undefined, FormData>(
    confirmLcDocument,
    undefined,
  );
  return (
    <form action={action} className="mt-3 flex flex-wrap items-center gap-3">
      <input type="hidden" name="paymentId" value={paymentId} />
      <button
        type="submit"
        disabled={pending}
        className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 rounded-card px-4 py-2 font-medium transition-colors"
      >
        {pending ? "Acknowledging…" : "Acknowledge LC"}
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

type Agg = ReturnType<typeof aggregatePaymentStatus>;
function StatusPill({ kind }: { kind: Agg }) {
  const map: Record<Agg, { label: string; classes: string }> = {
    awaiting: { label: "Awaiting", classes: "bg-bone text-ink border border-mist" },
    in_review: { label: "In review", classes: "bg-amber/15 text-amber border border-amber/40" },
    partial: { label: "Partial", classes: "bg-sage/15 text-sage border border-sage/40" },
    fully_paid: { label: "Fully paid", classes: "bg-sage text-paper" },
    rejected: { label: "Rejected", classes: "bg-madder/15 text-madder border border-madder/40" },
  };
  const { label, classes } = map[kind];
  return (
    <span className={`text-caption inline-flex items-center rounded-full px-2 py-0.5 ${classes}`}>
      {label}
    </span>
  );
}

function labelForStatus(status: PaymentStatus): string {
  switch (status) {
    case "pending":
      return "Awaiting buyer";
    case "submitted":
      return "Buyer submitted — your turn";
    case "confirmed":
      return "Confirmed";
    case "rejected":
      return "Rejected";
  }
}
