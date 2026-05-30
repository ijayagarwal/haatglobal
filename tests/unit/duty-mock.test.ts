import { describe, expect, it } from "vitest";
import { MOCK_DUTY_PROFILES, quoteMockDuty } from "@/lib/integrations/duty/mock";

describe("quoteMockDuty", () => {
  it("returns ddp=false for an unmapped destination", () => {
    const r = quoteMockDuty({
      toCountry: "ZW",
      hsCode: "621410",
      declaredValueInrMinor: 100_000,
      shippingInrMinor: 20_000,
    });
    expect(r.ddp).toBe(false);
    expect(r.dutyInrMinor).toBe(0);
    expect(r.taxInrMinor).toBe(0);
    expect(r.notes[0]).toMatch(/ZW/);
  });

  it("US silk shawl (HS 6214): 5% duty, 0% federal tax above de-minimis", () => {
    const r = quoteMockDuty({
      toCountry: "US",
      hsCode: "621410",
      declaredValueInrMinor: 7_000_000, // ~$840 — above de-minimis
      shippingInrMinor: 100_000,
    });
    expect(r.dutyInrMinor).toBe(350_000); // 5% of 7,000,000
    expect(r.taxInrMinor).toBe(0);
    expect(r.ddp).toBe(true);
  });

  it("US de-minimis: under $800 (~₹66,666) → no duty or tax", () => {
    const r = quoteMockDuty({
      toCountry: "US",
      hsCode: "621410",
      declaredValueInrMinor: 2_400_000, // ~$288
      shippingInrMinor: 100_000,
    });
    expect(r.dutyInrMinor).toBe(0);
    expect(r.taxInrMinor).toBe(0);
    expect(r.notes.some((n) => n.includes("de-minimis"))).toBe(true);
  });

  it("GB silk shawl: 12% duty + 20% VAT on (item + ship + duty)", () => {
    const r = quoteMockDuty({
      toCountry: "GB",
      hsCode: "621410",
      declaredValueInrMinor: 2_400_000,
      shippingInrMinor: 105_000,
    });
    expect(r.dutyInrMinor).toBe(288_000); // 0.12 × 2.4M
    // (2.4M + 105k + 288k) × 0.20 = 558,600
    expect(r.taxInrMinor).toBe(558_600);
    expect(r.notes.some((n) => n.includes("12%"))).toBe(true);
    expect(r.notes.some((n) => n.includes("20%"))).toBe(true);
  });

  it("SG: tariff-free → 0% duty + 9% GST", () => {
    const r = quoteMockDuty({
      toCountry: "SG",
      hsCode: "090411", // pepper
      declaredValueInrMinor: 95_000,
      shippingInrMinor: 80_000,
    });
    expect(r.dutyInrMinor).toBe(0);
    expect(r.taxInrMinor).toBe(Math.round((95_000 + 80_000) * 0.09));
  });

  it("falls back to the country MFN when the HS prefix isn't tabulated", () => {
    const r = quoteMockDuty({
      toCountry: "US",
      hsCode: "9999", // not in the table
      declaredValueInrMinor: 7_000_000,
      shippingInrMinor: 100_000,
    });
    expect(r.dutyInrMinor).toBe(7_000_000 * MOCK_DUTY_PROFILES.US.defaultDuty);
  });

  it("CA adds a provincial-PST advisory note", () => {
    const r = quoteMockDuty({
      toCountry: "CA",
      hsCode: "621410",
      declaredValueInrMinor: 2_400_000,
      shippingInrMinor: 115_000,
    });
    expect(r.notes.some((n) => n.includes("Provincial"))).toBe(true);
  });
});
