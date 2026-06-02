/**
 * Per-payment-term contract clauses — Plan P5.C052.
 *
 * Renders the payment-mechanics paragraph on a contract. Each
 * payment term selected by the buyer (LC, NET30, NET60, 30/70,
 * 50/50) carries its own promise of when funds move + against
 * which milestones — flat NET30 reads very differently from a
 * Letter of Credit.
 *
 * Returns plain-text clauses (no rich text) so both the PDF
 * renderer + the HTML view can share the output.
 */

export type ClauseBlock = {
  /** Short heading for the clause section. */
  title: string;
  /** Plain-text body — line breaks preserved on render. */
  body: string;
};

/**
 * Build the deal-specific clauses for a contract. Always returns
 * at least one block (payment mechanics); other blocks (escrow,
 * recourse) are constant across deals and live on the contract
 * page itself.
 */
export function buildContractClauses(input: {
  paymentTerms: string[];
  totalUsdMinor: number;
  leadTimeDays: number;
}): ClauseBlock[] {
  const blocks: ClauseBlock[] = [];

  if (input.paymentTerms.length === 0) {
    blocks.push({
      title: "Payment mechanics",
      body: "Payment terms to be agreed in writing by both parties before production begins.",
    });
    return blocks;
  }

  blocks.push({
    title: "Payment mechanics",
    body: paymentClauseBody(input.paymentTerms, input.totalUsdMinor, input.leadTimeDays),
  });

  return blocks;
}

function paymentClauseBody(terms: string[], totalUsdMinor: number, leadTimeDays: number): string {
  const lines: string[] = [];
  if (terms.length > 1) {
    lines.push(
      "Either of the following payment paths is acceptable; the parties confirm the chosen path in writing before production begins.",
    );
  }
  for (const term of terms) {
    const line = clauseForTerm(term, totalUsdMinor, leadTimeDays);
    if (line) lines.push(`• ${line}`);
  }
  return lines.join("\n");
}

const TOTAL = (minor: number): string =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(minor / 100);

function clauseForTerm(term: string, totalUsdMinor: number, leadTimeDays: number): string | null {
  switch (term) {
    case "LC":
      return `Letter of Credit (LC) for ${TOTAL(totalUsdMinor)} issued to the seller's bank within 14 days of this contract date; payable at sight against shipping documents per UCP 600.`;
    case "NET30":
      return `NET 30 — full ${TOTAL(totalUsdMinor)} payable to the seller's account within 30 days of shipment.`;
    case "NET60":
      return `NET 60 — full ${TOTAL(totalUsdMinor)} payable to the seller's account within 60 days of shipment.`;
    case "TT_30_70":
      return `30/70 split — 30% (${TOTAL(Math.round(totalUsdMinor * 0.3))}) on contract signing; 70% (${TOTAL(Math.round(totalUsdMinor * 0.7))}) on QC pass + pre-shipment, expected within ${leadTimeDays} days.`;
    case "TT_50_50":
      return `50/50 split — 50% (${TOTAL(Math.round(totalUsdMinor * 0.5))}) on contract signing; 50% on QC pass + pre-shipment, expected within ${leadTimeDays} days.`;
    default:
      return null;
  }
}
