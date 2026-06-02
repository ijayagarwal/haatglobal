/**
 * B2B contract payment-path derivation — Plan P5.C056-059.
 *
 * Pure helpers that translate a contract's total + payment terms
 * into a structured set of installments. The acceptQuote action
 * (P5.C042 → updated for P5.C056) seeds rfq_contract_payments rows
 * from `derivePaymentPlan` synchronously inside the same tx that
 * inserts the contract.
 *
 * Build Spec §9.3:
 *   • Total < $10K  → method 'escrow' (Razorpay International)
 *   • Total ≥ $10K  → method 'wire'   (UTR-confirmed bank wire)
 *   • LC in terms   → method 'lc'     (overrides total-based path)
 *
 * Split tracking:
 *   • TT_30_70 → 30% deposit + 70% final
 *   • TT_50_50 → 50% deposit + 50% final
 *   • Single-event terms (LC, NET30, NET60) → 100% as 'full'
 *
 * Rounding: deposit gets the larger half on odd totals so the two
 * rows sum back to the contract total exactly.
 */

export const WIRE_THRESHOLD_USD_MINOR = 1_000_000; // $10,000.00

export type PaymentMethod = "escrow" | "wire" | "lc";
export type PaymentRole = "full" | "deposit" | "final";

export type PaymentInstallment = {
  role: PaymentRole;
  percent: number;
  amountUsdMinor: number;
  /** Short human label used on the contract page. */
  label: string;
};

export type PaymentPlan = {
  method: PaymentMethod;
  installments: PaymentInstallment[];
};

/**
 * Decide whether this contract is escrow, wire, or LC.
 */
export function derivePaymentMethod(totalUsdMinor: number, paymentTerms: string[]): PaymentMethod {
  if (paymentTerms.includes("LC")) return "lc";
  if (totalUsdMinor >= WIRE_THRESHOLD_USD_MINOR) return "wire";
  return "escrow";
}

/**
 * Build the full payment plan (method + installments). Same input
 * always produces same output — pure.
 */
export function derivePaymentPlan(totalUsdMinor: number, paymentTerms: string[]): PaymentPlan {
  const method = derivePaymentMethod(totalUsdMinor, paymentTerms);
  const installments = deriveInstallments(totalUsdMinor, paymentTerms);
  return { method, installments };
}

function deriveInstallments(totalUsdMinor: number, paymentTerms: string[]): PaymentInstallment[] {
  if (paymentTerms.includes("TT_30_70")) {
    return splitInstallments(totalUsdMinor, 30, 70);
  }
  if (paymentTerms.includes("TT_50_50")) {
    return splitInstallments(totalUsdMinor, 50, 50);
  }
  return [
    {
      role: "full",
      percent: 100,
      amountUsdMinor: totalUsdMinor,
      label: "Full payment",
    },
  ];
}

function splitInstallments(
  totalUsdMinor: number,
  depositPct: number,
  finalPct: number,
): PaymentInstallment[] {
  // Deposit gets the cents-rounding bias so the sum reconciles exactly.
  const finalAmount = Math.floor((totalUsdMinor * finalPct) / 100);
  const depositAmount = totalUsdMinor - finalAmount;
  return [
    {
      role: "deposit",
      percent: depositPct,
      amountUsdMinor: depositAmount,
      label: `${depositPct}% deposit`,
    },
    {
      role: "final",
      percent: finalPct,
      amountUsdMinor: finalAmount,
      label: `${finalPct}% pre-shipment`,
    },
  ];
}

export type PaymentStatus = "pending" | "submitted" | "confirmed" | "rejected";

/**
 * Aggregated confirmation state across all installments. Useful
 * for the contract header pill ("Fully paid" / "Partial" / "Awaiting").
 */
export function aggregatePaymentStatus(
  installments: Array<{ status: PaymentStatus }>,
): "awaiting" | "partial" | "in_review" | "fully_paid" | "rejected" {
  if (installments.length === 0) return "awaiting";
  if (installments.some((i) => i.status === "rejected")) return "rejected";
  if (installments.every((i) => i.status === "confirmed")) return "fully_paid";
  const confirmed = installments.filter((i) => i.status === "confirmed").length;
  const submitted = installments.filter((i) => i.status === "submitted").length;
  if (confirmed > 0) return "partial";
  if (submitted > 0) return "in_review";
  return "awaiting";
}
