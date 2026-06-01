/**
 * Smart Returns auto-router tests — Plan P4.C060.
 *
 * Pure decision function — pin every tier × reason combination so
 * regressions in the Build Spec §8.3 rules surface immediately.
 */

import { describe, expect, it } from "vitest";
import { refundedAmountMinor, routeRefund } from "@/lib/refunds/routing";

describe("routeRefund — Tier 1 (<$50)", () => {
  it("damaged_in_transit → keep-it refund, full, auto-approved", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 30_00, reason: "damaged_in_transit" });
    expect(d.tier).toBe("keep_it");
    expect(d.resolution).toBe("keep_it_refund");
    expect(d.refundFraction).toBe(1);
    expect(d.autoApprove).toBe(true);
  });

  it("not_as_described → still keep-it refund (under $50 dominates reason)", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 30_00, reason: "not_as_described" });
    expect(d.tier).toBe("keep_it");
    expect(d.resolution).toBe("keep_it_refund");
    expect(d.refundFraction).toBe(1);
  });

  it("just under the ceiling ($49.99) still tier 1", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 49_99, reason: "other" });
    expect(d.tier).toBe("keep_it");
  });
});

describe("routeRefund — Tier 2 ($50-$500)", () => {
  it("damaged_in_transit at $80 → full keep-it (no-fault auto-approve)", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 80_00, reason: "damaged_in_transit" });
    expect(d.tier).toBe("partial_or_return");
    expect(d.resolution).toBe("keep_it_refund");
    expect(d.refundFraction).toBe(1);
    expect(d.autoApprove).toBe(true);
  });

  it("wrong_item at $200 → full keep-it (no-fault)", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 200_00, reason: "wrong_item" });
    expect(d.resolution).toBe("keep_it_refund");
    expect(d.refundFraction).toBe(1);
  });

  it("never_arrived at $200 → full keep-it (no-fault)", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 200_00, reason: "never_arrived" });
    expect(d.resolution).toBe("keep_it_refund");
  });

  it("not_as_described at $200 → partial refund (60%)", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 200_00, reason: "not_as_described" });
    expect(d.tier).toBe("partial_or_return");
    expect(d.resolution).toBe("partial_refund");
    expect(d.refundFraction).toBe(0.6);
    expect(d.autoApprove).toBe(true);
  });

  it("other at $400 → partial refund", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 400_00, reason: "other" });
    expect(d.resolution).toBe("partial_refund");
    expect(d.refundFraction).toBe(0.6);
  });

  it("just under the tier-3 ceiling ($499.99) still tier 2", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 499_99, reason: "damaged_in_transit" });
    expect(d.tier).toBe("partial_or_return");
  });
});

describe("routeRefund — Tier 3 ($500+)", () => {
  it("damaged_in_transit at $600 → full-return-with-ops-review", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 600_00, reason: "damaged_in_transit" });
    expect(d.tier).toBe("full_return");
    expect(d.resolution).toBe("full_refund_return");
    expect(d.refundFraction).toBe(1);
    expect(d.autoApprove).toBe(false);
  });

  it("wrong_item at $1000 → full-return-with-ops-review", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 1000_00, reason: "wrong_item" });
    expect(d.tier).toBe("full_return");
    expect(d.resolution).toBe("full_refund_return");
    expect(d.autoApprove).toBe(false);
  });

  it("not_as_described at $800 → partial refund, not auto-approved", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 800_00, reason: "not_as_described" });
    expect(d.tier).toBe("full_return");
    expect(d.resolution).toBe("partial_refund");
    expect(d.refundFraction).toBe(0.6);
    expect(d.autoApprove).toBe(false);
  });

  it("other at $5000 → partial, ops review", () => {
    const d = routeRefund({ lineUsdEquivalentMinor: 5000_00, reason: "other" });
    expect(d.autoApprove).toBe(false);
  });
});

describe("refundedAmountMinor", () => {
  it("returns the full line amount on a full-refund decision", () => {
    const decision = routeRefund({
      lineUsdEquivalentMinor: 30_00,
      reason: "damaged_in_transit",
    });
    expect(refundedAmountMinor(2_499_99, decision)).toBe(2_499_99);
  });

  it("returns 60% on a partial-refund decision, floored", () => {
    const decision = routeRefund({
      lineUsdEquivalentMinor: 200_00,
      reason: "not_as_described",
    });
    // 0.6 × 10_001 minor units = 6_000.6 → 6_000 (floor, never round up).
    expect(refundedAmountMinor(10_001, decision)).toBe(6_000);
  });

  it("never returns more than the original line amount", () => {
    const decision = routeRefund({
      lineUsdEquivalentMinor: 200_00,
      reason: "not_as_described",
    });
    expect(refundedAmountMinor(100, decision)).toBeLessThanOrEqual(100);
  });
});
