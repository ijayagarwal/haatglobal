import { describe, expect, it } from "vitest";
import {
  MOCK_LOGISTICS_MAX_WEIGHT_G,
  MOCK_LOGISTICS_TARIFFS,
  quoteMockRate,
} from "@/lib/integrations/logistics/mock";

describe("quoteMockRate", () => {
  it("covers every SHIP_TO_COUNTRIES destination with a tariff", () => {
    const codes = ["US", "GB", "AE", "CA", "AU", "SG", "DE", "FR"];
    for (const c of codes) {
      expect(MOCK_LOGISTICS_TARIFFS[c], `tariff missing for ${c}`).toBeDefined();
    }
  });

  it("hits the base tariff for the first 500g", () => {
    const r = quoteMockRate({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 480,
      declaredValueInrMinor: 2_400_000,
    });
    if (!r.ok) throw new Error("expected ok");
    expect(r.rate.amountInrMinor).toBe(100_000); // ₹1000 = 100,000 paise
    expect(r.rate.etaBusinessDays).toEqual([5, 9]);
  });

  it("adds one extra 500g packet when the parcel rounds up", () => {
    // 600g → ceil((600-500)/500) = 1 extra packet.
    const r = quoteMockRate({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 600,
      declaredValueInrMinor: 100,
    });
    if (!r.ok) throw new Error("expected ok");
    // 1000 + 670 = 1670 INR.
    expect(r.rate.amountInrMinor).toBe(167_000);
  });

  it("rounds up partial 500g packets — 501g and 999g cost the same as 1000g", () => {
    const a = quoteMockRate({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 501,
      declaredValueInrMinor: 100,
    });
    const b = quoteMockRate({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 999,
      declaredValueInrMinor: 100,
    });
    const c = quoteMockRate({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 1000,
      declaredValueInrMinor: 100,
    });
    if (!a.ok || !b.ok || !c.ok) throw new Error("expected ok");
    expect(a.rate.amountInrMinor).toBe(b.rate.amountInrMinor);
    expect(b.rate.amountInrMinor).toBe(c.rate.amountInrMinor);
  });

  it("falls back to a flat worldwide rate for out-of-list destinations", () => {
    const r = quoteMockRate({
      fromCountry: "IN",
      toCountry: "ZW",
      weightG: 300,
      declaredValueInrMinor: 100,
    });
    if (!r.ok) throw new Error("expected a fallback rate");
    expect(r.rate.amountInrMinor).toBeGreaterThan(0);
  });

  it("misses on weight beyond the configured ceiling", () => {
    const r = quoteMockRate({
      fromCountry: "IN",
      toCountry: "US",
      weightG: MOCK_LOGISTICS_MAX_WEIGHT_G + 1,
      declaredValueInrMinor: 100,
    });
    if (r.ok) throw new Error("expected miss");
    expect(r.miss.reason).toBe("weight_exceeds_max");
  });
});
