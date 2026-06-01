/**
 * Shared types for the seller monthly statement + FIRC PDF
 * generators. Plan P4.C073-074.
 *
 * Lives in its own module so the pure-render PDFs (.tsx) and the
 * loader/orchestrator (.ts) share one shape without importing each
 * other.
 */

export type MonthlyStatementLine = {
  orderNumber: string;
  placedAt: Date;
  deliveredAt: Date | null;
  buyerCountry: string;
  buyerCurrency: string;
  buyerPaidMinor: number;
  grossInrMinor: number;
  commissionInrMinor: number;
  netInrMinor: number;
  refundedInrMinor: number;
};

export type MonthlyStatementInput = {
  sellerId: string;
  sellerBusinessName: string;
  /** YYYY-MM — the month the statement covers. */
  yearMonth: string;
  /** Start (inclusive) + end (exclusive) of the month, UTC. */
  rangeStart: Date;
  rangeEnd: Date;
  lines: MonthlyStatementLine[];
  totals: {
    grossInrMinor: number;
    commissionInrMinor: number;
    refundedInrMinor: number;
    netInrMinor: number;
  };
  /** Commission rate at statement-generation time, basis points. */
  commissionBps: number;
};

export type FircInput = {
  sellerId: string;
  sellerBusinessName: string;
  payoutId: string;
  utr: string;
  amountInrMinor: number;
  settledAt: Date;
  /** Per-source-currency breakdown — what the buyer paid in. */
  sources: Array<{
    currency: string;
    amountMinor: number;
    inrMinor: number;
  }>;
  bankAccountLast4: string | null;
  ifsc: string | null;
};
