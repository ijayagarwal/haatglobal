/**
 * Payment-path derivation — Plan P5.C060.
 *
 * Pins the method-selection rule + the installment math. Every
 * downstream surface (PaymentsSection rendering, action guards,
 * admin queue) depends on these — if a contract gets the wrong
 * method or the dollars don't sum, every payment row shipped is
 * wrong too.
 */

import { describe, expect, it } from "vitest";
import {
  aggregatePaymentStatus,
  derivePaymentMethod,
  derivePaymentPlan,
  WIRE_THRESHOLD_USD_MINOR,
} from "@/lib/rfq/payment-paths";

describe("derivePaymentMethod", () => {
  it("uses escrow for amounts strictly below the wire threshold", () => {
    expect(derivePaymentMethod(WIRE_THRESHOLD_USD_MINOR - 1, ["NET30"])).toBe("escrow");
    expect(derivePaymentMethod(500_000, ["NET30"])).toBe("escrow"); // $5K
  });

  it("uses wire at the threshold exactly", () => {
    expect(derivePaymentMethod(WIRE_THRESHOLD_USD_MINOR, ["NET30"])).toBe("wire");
  });

  it("uses wire for amounts above the threshold", () => {
    expect(derivePaymentMethod(5_000_000, ["NET30"])).toBe("wire"); // $50K
  });

  it("uses LC whenever LC is in the terms, regardless of amount", () => {
    expect(derivePaymentMethod(500_000, ["LC"])).toBe("lc"); // $5K → still LC
    expect(derivePaymentMethod(5_000_000, ["LC", "NET30"])).toBe("lc");
  });

  it("falls through to escrow when LC isn't picked + total is small", () => {
    expect(derivePaymentMethod(100_000, ["NET60"])).toBe("escrow");
  });
});

describe("derivePaymentPlan — single-event terms", () => {
  it("returns one 100% installment for NET30", () => {
    const plan = derivePaymentPlan(500_000, ["NET30"]);
    expect(plan.installments).toHaveLength(1);
    expect(plan.installments[0]?.role).toBe("full");
    expect(plan.installments[0]?.percent).toBe(100);
    expect(plan.installments[0]?.amountUsdMinor).toBe(500_000);
  });

  it("returns one 100% installment for NET60", () => {
    expect(derivePaymentPlan(500_000, ["NET60"]).installments[0]?.percent).toBe(100);
  });

  it("returns one 100% installment for LC", () => {
    const plan = derivePaymentPlan(2_000_000, ["LC"]);
    expect(plan.method).toBe("lc");
    expect(plan.installments).toHaveLength(1);
    expect(plan.installments[0]?.amountUsdMinor).toBe(2_000_000);
  });
});

describe("derivePaymentPlan — split terms", () => {
  it("renders 30/70 split with correct dollar amounts", () => {
    const plan = derivePaymentPlan(1_000_000, ["TT_30_70"]);
    expect(plan.installments).toHaveLength(2);
    const [dep, fin] = plan.installments;
    expect(dep?.role).toBe("deposit");
    expect(dep?.percent).toBe(30);
    expect(dep?.amountUsdMinor).toBe(300_000); // 30% of $10K
    expect(fin?.role).toBe("final");
    expect(fin?.percent).toBe(70);
    expect(fin?.amountUsdMinor).toBe(700_000); // 70%
  });

  it("renders 50/50 split with equal halves", () => {
    const plan = derivePaymentPlan(1_000_000, ["TT_50_50"]);
    const [dep, fin] = plan.installments;
    expect(dep?.amountUsdMinor).toBe(500_000);
    expect(fin?.amountUsdMinor).toBe(500_000);
  });

  it("reconciles split amounts back to the contract total on odd values", () => {
    // Pathological case — $123.45 total split 30/70: 30% = 37.035 → rounds.
    const plan = derivePaymentPlan(12_345, ["TT_30_70"]);
    const sum = plan.installments.reduce((acc, i) => acc + i.amountUsdMinor, 0);
    expect(sum).toBe(12_345);
  });

  it("biases the rounding error onto the deposit so the final is the clean number", () => {
    const plan = derivePaymentPlan(10_001, ["TT_30_70"]);
    const final = plan.installments.find((i) => i.role === "final");
    // 70% of 10001 = 7000.7 → floor → 7000 (the clean part)
    expect(final?.amountUsdMinor).toBe(7_000);
    const deposit = plan.installments.find((i) => i.role === "deposit");
    expect(deposit?.amountUsdMinor).toBe(3_001);
  });
});

describe("derivePaymentPlan — method selection lives at the plan level too", () => {
  it("flags a split TT_30_70 as escrow when total < $10K", () => {
    expect(derivePaymentPlan(500_000, ["TT_30_70"]).method).toBe("escrow");
  });

  it("flags the same split as wire when total ≥ $10K", () => {
    expect(derivePaymentPlan(WIRE_THRESHOLD_USD_MINOR, ["TT_30_70"]).method).toBe("wire");
  });
});

describe("aggregatePaymentStatus", () => {
  it("returns awaiting for an empty plan", () => {
    expect(aggregatePaymentStatus([])).toBe("awaiting");
  });

  it("returns awaiting when every installment is pending", () => {
    expect(aggregatePaymentStatus([{ status: "pending" }, { status: "pending" }])).toBe("awaiting");
  });

  it("returns in_review when something is submitted but nothing confirmed", () => {
    expect(aggregatePaymentStatus([{ status: "submitted" }, { status: "pending" }])).toBe(
      "in_review",
    );
  });

  it("returns partial when at least one is confirmed but not all", () => {
    expect(aggregatePaymentStatus([{ status: "confirmed" }, { status: "pending" }])).toBe(
      "partial",
    );
  });

  it("returns fully_paid only when every installment is confirmed", () => {
    expect(aggregatePaymentStatus([{ status: "confirmed" }, { status: "confirmed" }])).toBe(
      "fully_paid",
    );
  });

  it("returns rejected when any installment is rejected (escalates)", () => {
    expect(aggregatePaymentStatus([{ status: "confirmed" }, { status: "rejected" }])).toBe(
      "rejected",
    );
  });
});
