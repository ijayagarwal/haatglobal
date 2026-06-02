/**
 * Per-payment-term contract clauses — Plan P5.C055.
 *
 * Pins what the rendered contract paragraph says for each payment
 * term + the dollar-amount math for split payments. The PDF + the
 * HTML contract view both render through this — if the math is
 * wrong, both surfaces are wrong.
 */

import { describe, expect, it } from "vitest";
import { buildContractClauses } from "@/lib/rfq/contract-clauses";

describe("buildContractClauses", () => {
  it("falls back to a 'to be agreed' line when no terms are set", () => {
    const out = buildContractClauses({
      paymentTerms: [],
      totalUsdMinor: 100_000,
      leadTimeDays: 30,
    });
    expect(out).toHaveLength(1);
    expect(out[0]?.title).toBe("Payment mechanics");
    expect(out[0]?.body).toMatch(/agreed in writing/);
  });

  it("renders a single LC clause", () => {
    const out = buildContractClauses({
      paymentTerms: ["LC"],
      totalUsdMinor: 1_000_000, // $10,000
      leadTimeDays: 30,
    });
    expect(out[0]?.body).toContain("Letter of Credit (LC)");
    expect(out[0]?.body).toContain("$10,000.00");
    expect(out[0]?.body).toContain("UCP 600");
  });

  it("renders a NET30 clause", () => {
    const out = buildContractClauses({
      paymentTerms: ["NET30"],
      totalUsdMinor: 500_000, // $5,000
      leadTimeDays: 21,
    });
    expect(out[0]?.body).toContain("NET 30");
    expect(out[0]?.body).toContain("$5,000.00");
    expect(out[0]?.body).toContain("30 days of shipment");
  });

  it("renders a NET60 clause", () => {
    const out = buildContractClauses({
      paymentTerms: ["NET60"],
      totalUsdMinor: 500_000,
      leadTimeDays: 21,
    });
    expect(out[0]?.body).toContain("NET 60");
    expect(out[0]?.body).toContain("60 days of shipment");
  });

  it("splits 30/70 advance + pre-shipment correctly", () => {
    const out = buildContractClauses({
      paymentTerms: ["TT_30_70"],
      totalUsdMinor: 1_000_000, // $10,000
      leadTimeDays: 14,
    });
    expect(out[0]?.body).toContain("$3,000.00");
    expect(out[0]?.body).toContain("$7,000.00");
    expect(out[0]?.body).toContain("14 days");
  });

  it("splits 50/50 correctly", () => {
    const out = buildContractClauses({
      paymentTerms: ["TT_50_50"],
      totalUsdMinor: 1_000_000, // $10,000
      leadTimeDays: 14,
    });
    expect(out[0]?.body).toContain("$5,000.00");
  });

  it("lists multiple terms as an either/or with a chooser hint", () => {
    const out = buildContractClauses({
      paymentTerms: ["LC", "NET30"],
      totalUsdMinor: 100_000,
      leadTimeDays: 30,
    });
    expect(out[0]?.body).toMatch(/Either of the following payment paths/);
    expect(out[0]?.body).toMatch(/Letter of Credit/);
    expect(out[0]?.body).toMatch(/NET 30/);
  });

  it("ignores unknown payment-term codes", () => {
    const out = buildContractClauses({
      paymentTerms: ["FAKE_TERM"],
      totalUsdMinor: 100_000,
      leadTimeDays: 30,
    });
    // Header still rendered, body has the prelude but no usable line.
    expect(out[0]?.title).toBe("Payment mechanics");
    expect(out[0]?.body).not.toMatch(/Letter of Credit/);
  });
});
