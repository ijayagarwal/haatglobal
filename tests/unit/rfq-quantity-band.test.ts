/**
 * RFQ constants + quantityBandFor — Plan P5.C025.
 *
 * Pins the bucket boundaries so the matcher's RFQ-to-seller
 * matching (P5.C026-030) stays in sync with the wizard's
 * B2BSourcingInterests bucket. They MUST agree.
 */

import { describe, expect, it } from "vitest";
import {
  quantityBandFor,
  RFQ_CERTIFICATIONS,
  RFQ_MATERIALS,
  RFQ_OPEN_WINDOW_HOURS,
  RFQ_PAYMENT_TERMS,
} from "@/lib/rfq/constants";

describe("quantityBandFor", () => {
  it("≤100 → small", () => {
    expect(quantityBandFor(1)).toBe("small");
    expect(quantityBandFor(100)).toBe("small");
  });

  it("101-1000 → medium", () => {
    expect(quantityBandFor(101)).toBe("medium");
    expect(quantityBandFor(1_000)).toBe("medium");
  });

  it("1001-10000 → large", () => {
    expect(quantityBandFor(1_001)).toBe("large");
    expect(quantityBandFor(10_000)).toBe("large");
  });

  it(">10000 → container", () => {
    expect(quantityBandFor(10_001)).toBe("container");
    expect(quantityBandFor(1_000_000)).toBe("container");
  });
});

describe("RFQ vocabulary tables", () => {
  it("materials are unique + non-empty", () => {
    const set = new Set(RFQ_MATERIALS);
    expect(set.size).toBe(RFQ_MATERIALS.length);
    for (const m of RFQ_MATERIALS) expect(m).not.toBe("");
  });

  it("certifications are unique + non-empty", () => {
    const set = new Set(RFQ_CERTIFICATIONS);
    expect(set.size).toBe(RFQ_CERTIFICATIONS.length);
    for (const c of RFQ_CERTIFICATIONS) expect(c).not.toBe("");
  });

  it("payment terms have unique value codes", () => {
    const values = RFQ_PAYMENT_TERMS.map((p) => p.value);
    expect(new Set(values).size).toBe(values.length);
  });

  it("spec-required certifications are all present", () => {
    // Build Spec §C024 names these explicitly.
    for (const c of ["ISO 9001", "FSSAI", "APEDA", "BIS", "Fair Trade", "Organic", "OEKO-TEX"]) {
      expect((RFQ_CERTIFICATIONS as readonly string[]).includes(c)).toBe(true);
    }
  });
});

describe("RFQ_OPEN_WINDOW_HOURS", () => {
  it("is 48 — Build Spec §9.2 close window", () => {
    expect(RFQ_OPEN_WINDOW_HOURS).toBe(48);
  });
});
