"use client";

import { useActionState } from "react";
import type { RfqContractPayment } from "@/lib/db/schema";
import {
  markEscrowPaid,
  type PaymentActionState,
  submitLcDocument,
  submitWireUtr,
} from "@/lib/rfq/payment-actions";
import { aggregatePaymentStatus, type PaymentStatus } from "@/lib/rfq/payment-paths";

/**
 * Buyer's payments section — Plan P5.C056-059.
 *
 * Renders the contract's payment plan (one row per installment)
 * + the correct buyer action surface per method (wire UTR submit,
 * LC upload, or mock escrow). The seller's parallel view lives
 * in /seller/contracts/[contractId]/SellerPaymentsSection.tsx.
 */
export function PaymentsSection({
  payments,
  wireAccountLines,
}: {
  payments: RfqContractPayment[];
  wireAccountLines: string[];
}) {
  if (payments.length === 0) {
    return (
      <p className="text-body-sm text-stone">
        No payment plan on file. Contact support if you accepted this contract recently.
      </p>
    );
  }

  const agg = aggregatePaymentStatus(payments.map((p) => ({ status: p.status as PaymentStatus })));
  const method = payments[0]?.method ?? "escrow";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between">
        <p className="text-body-sm text-stone">
          Method: <span className="text-ink font-medium uppercase">{method}</span>
        </p>
        <StatusPill kind={agg} />
      </div>

      {method === "wire" && wireAccountLines.length > 0 && (
        <div className="border-mist bg-bone-d/40 rounded-card border p-4">
          <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
            Wire to this account
          </p>
          <ul className="text-body-sm text-ink font-mono leading-relaxed">
            {wireAccountLines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="text-caption text-stone mt-2">
            After your bank sends the wire, paste the UTR / SWIFT reference below for admin
            verification.
          </p>
        </div>
      )}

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
            <p className="text-caption text-stone mb-3">
              Status:{" "}
              <span className={statusClass(p.status as PaymentStatus)}>
                {labelForStatus(p.status as PaymentStatus)}
              </span>
            </p>

            {p.status !== "confirmed" && p.method === "wire" && <WireUtrForm payment={p} />}
            {p.status !== "confirmed" && p.method === "lc" && <LcUploadForm payment={p} />}
            {p.status !== "confirmed" && p.method === "escrow" && <EscrowMockForm payment={p} />}

            {p.status === "submitted" && p.method === "wire" && (
              <p className="text-body-sm text-stone mt-2">
                <span className="text-ink">UTR:</span>{" "}
                <span className="font-mono">{p.bankWireUtrRef}</span> — admin reviewing.
              </p>
            )}
            {p.status === "submitted" && p.method === "lc" && p.lcDocumentUrl && (
              <p className="text-body-sm text-stone mt-2">
                Submitted —{" "}
                <a
                  href={p.lcDocumentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-indigo underline-offset-2 hover:underline"
                >
                  open LC
                </a>{" "}
                — awaiting seller acknowledgement.
              </p>
            )}
            {p.status === "rejected" && p.notes && (
              <p className="text-madder text-body-sm mt-2">{p.notes}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function WireUtrForm({ payment }: { payment: RfqContractPayment }) {
  const [state, action, pending] = useActionState<PaymentActionState | undefined, FormData>(
    submitWireUtr,
    undefined,
  );
  return (
    <form action={action} className="mt-2 flex flex-col gap-2">
      <input type="hidden" name="paymentId" value={payment.id} />
      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          UTR / SWIFT reference
        </span>
        <input
          type="text"
          name="utrRef"
          required
          minLength={6}
          maxLength={60}
          defaultValue={payment.bankWireUtrRef ?? ""}
          placeholder="e.g. UTRHDFC1234567"
          className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none font-mono"
        />
      </label>
      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Note <span className="text-stone/60 normal-case">(optional)</span>
        </span>
        <input
          type="text"
          name="notes"
          maxLength={500}
          className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center self-start rounded-card px-4 py-2 font-medium transition-colors"
      >
        {pending ? "Submitting…" : "Submit UTR"}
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

function LcUploadForm({ payment }: { payment: RfqContractPayment }) {
  const [state, action, pending] = useActionState<PaymentActionState | undefined, FormData>(
    submitLcDocument,
    undefined,
  );
  return (
    <form action={action} className="mt-2 flex flex-col gap-2">
      <input type="hidden" name="paymentId" value={payment.id} />
      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          LC document URL
        </span>
        <input
          type="url"
          name="lcDocumentUrl"
          required
          defaultValue={payment.lcDocumentUrl ?? ""}
          placeholder="https://your-bank.example/lc/123"
          className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>
      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Note <span className="text-stone/60 normal-case">(optional)</span>
        </span>
        <input
          type="text"
          name="notes"
          maxLength={500}
          className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center self-start rounded-card px-4 py-2 font-medium transition-colors"
      >
        {pending ? "Submitting…" : "Submit LC"}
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

function EscrowMockForm({ payment }: { payment: RfqContractPayment }) {
  const [state, action, pending] = useActionState<PaymentActionState | undefined, FormData>(
    markEscrowPaid,
    undefined,
  );
  return (
    <form action={action} className="mt-2 flex flex-col gap-2">
      <input type="hidden" name="paymentId" value={payment.id} />
      <input type="hidden" name="paymentIntentId" value={`pi_mock_${payment.id.slice(0, 8)}`} />
      <p className="text-caption text-stone">
        Escrow runs via the haat-managed payment gateway. During early access this records your
        payment intent — our team confirms the transfer details with you by email before any money
        moves.
      </p>
      <button
        type="submit"
        disabled={pending}
        className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center self-start rounded-card px-4 py-2 font-medium transition-colors"
      >
        {pending ? "Recording…" : "Pay via escrow"}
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

function statusClass(status: PaymentStatus): string {
  if (status === "confirmed") return "text-sage font-medium";
  if (status === "submitted") return "text-amber";
  if (status === "rejected") return "text-madder";
  return "text-stone";
}

function labelForStatus(status: PaymentStatus): string {
  switch (status) {
    case "pending":
      return "Awaiting payment";
    case "submitted":
      return "Under review";
    case "confirmed":
      return "Confirmed";
    case "rejected":
      return "Rejected";
  }
}
