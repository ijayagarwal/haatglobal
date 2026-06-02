/**
 * Pure quote-lifecycle helpers — Plan P5.C042-043.
 *
 * The accept / counter / resubmit transitions touch the
 * (quote.status, rfq.status, counterOffer) tuple in tightly
 * constrained ways. These helpers pin the rules + return
 * actionable decisions; the server actions wrap them with DB
 * transactions + side effects.
 *
 * State machine (per Build Spec §9.2 + plan P5):
 *
 *   invited      —seller submit→             submitted
 *   submitted    —seller resubmit→           submitted
 *   submitted    —buyer counter→             countered  (one round only)
 *   countered    —seller resubmit→           submitted  (counter cleared)
 *   countered    —seller withdraw→           withdrawn
 *   submitted    —buyer accept→              accepted   (+rfq awarded)
 *   countered    —buyer accept→              accepted   (uses counter terms)
 *   submitted    —another quote accepted→    declined
 *   any-active   —rfq window elapses→        expired    (via cron)
 */

export type QuoteStatus =
  | "invited"
  | "submitted"
  | "countered"
  | "accepted"
  | "declined"
  | "withdrawn"
  | "expired";

export type RfqStatus = "open" | "awarded" | "closed" | "cancelled";

export type AcceptPreconditions = {
  rfqStatus: RfqStatus;
  rfqClosesAt: Date;
  quoteStatus: QuoteStatus;
  /** Buyer's typed signature — required to accept. */
  signatureName: string;
  now?: Date;
};

export type CheckResult = { ok: true } | { ok: false; reason: string };

/**
 * Decide whether the buyer can accept this quote right now.
 * Pure — caller wraps in DB transaction.
 */
export function canAcceptQuote(input: AcceptPreconditions): CheckResult {
  const now = input.now ?? new Date();
  if (input.rfqStatus !== "open") {
    return { ok: false, reason: "This RFQ is no longer open." };
  }
  if (new Date(input.rfqClosesAt).getTime() <= now.getTime()) {
    return { ok: false, reason: "The RFQ window has closed." };
  }
  if (input.quoteStatus !== "submitted" && input.quoteStatus !== "countered") {
    return { ok: false, reason: "Only submitted or countered quotes can be accepted." };
  }
  const trimmed = input.signatureName.trim();
  if (trimmed.length < 2) {
    return { ok: false, reason: "Type your full name to sign the contract." };
  }
  if (trimmed.length > 120) {
    return { ok: false, reason: "Signature is too long." };
  }
  return { ok: true };
}

export type CounterPreconditions = {
  rfqStatus: RfqStatus;
  rfqClosesAt: Date;
  quoteStatus: QuoteStatus;
  /** Whether this quote has already been countered in this round. */
  hasExistingCounter: boolean;
  /** At least one of price/leadTime/paymentTerms must change. */
  counterOffer: {
    unitPriceUsdMinor?: number | null;
    leadTimeDays?: number | null;
    paymentTerms?: string[];
    notes?: string;
  };
  now?: Date;
};

export function canCounterQuote(input: CounterPreconditions): CheckResult {
  const now = input.now ?? new Date();
  if (input.rfqStatus !== "open") {
    return { ok: false, reason: "This RFQ is no longer open." };
  }
  if (new Date(input.rfqClosesAt).getTime() <= now.getTime()) {
    return { ok: false, reason: "The RFQ window has closed." };
  }
  if (input.quoteStatus !== "submitted") {
    return { ok: false, reason: "Only submitted quotes can be countered." };
  }
  if (input.hasExistingCounter) {
    return { ok: false, reason: "You've already countered this quote — one round only." };
  }
  // At least one substantive change is required.
  const c = input.counterOffer;
  const changed =
    (c.unitPriceUsdMinor != null && c.unitPriceUsdMinor > 0) ||
    (c.leadTimeDays != null && c.leadTimeDays > 0) ||
    (c.paymentTerms != null && c.paymentTerms.length > 0);
  if (!changed) {
    return { ok: false, reason: "Counter-offer must change at least one term." };
  }
  return { ok: true };
}

/**
 * What status do non-winning quotes get when one is accepted?
 * All `submitted`, `countered`, `invited` quotes for the RFQ flip
 * to `declined` (the matcher invited them; politeness + closed
 * book require the explicit decline).
 */
export const LOSING_QUOTE_STATUSES_TO_DECLINE: QuoteStatus[] = [
  "invited",
  "submitted",
  "countered",
];

/**
 * The contract's snapshotted terms — derived from either the
 * accepted quote OR the buyer's countered terms layered over the
 * quote. The buyer's accept inherits whichever set is final.
 */
export type ContractTerms = {
  unitPriceUsdMinor: number;
  quantity: number;
  totalUsdMinor: number;
  leadTimeDays: number;
  paymentTerms: string[];
};

export function deriveContractTerms(input: {
  quote: {
    unitPriceUsdMinor: number | null;
    leadTimeDays: number | null;
    paymentTerms: string[];
  };
  counterOffer: {
    unitPriceUsdMinor?: number;
    leadTimeDays?: number;
    paymentTerms?: string[];
  } | null;
  rfqQuantity: number;
}): ContractTerms | null {
  const unitPriceUsdMinor = input.counterOffer?.unitPriceUsdMinor ?? input.quote.unitPriceUsdMinor;
  const leadTimeDays = input.counterOffer?.leadTimeDays ?? input.quote.leadTimeDays;
  const paymentTerms =
    input.counterOffer?.paymentTerms && input.counterOffer.paymentTerms.length > 0
      ? input.counterOffer.paymentTerms
      : input.quote.paymentTerms;

  if (unitPriceUsdMinor == null || leadTimeDays == null) return null;

  return {
    unitPriceUsdMinor,
    leadTimeDays,
    paymentTerms,
    quantity: input.rfqQuantity,
    totalUsdMinor: unitPriceUsdMinor * input.rfqQuantity,
  };
}
