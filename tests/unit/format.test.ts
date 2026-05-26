import { describe, expect, it } from "vitest";
import { formatCurrency, formatDate, formatNumber } from "@/lib/i18n/format";

describe("formatCurrency", () => {
  it("uses Indian lakh grouping for INR", () => {
    // ₹4,20,000 (not 420,000) — the haat-critical grouping
    expect(formatCurrency(420000, "INR", { hideDecimals: true })).toBe("₹4,20,000");
  });

  it("formats USD with $ and 2 decimals by default", () => {
    expect(formatCurrency(84, "USD")).toBe("$84.00");
  });

  it("divides by 100 when fromMinor is set (cents → dollars)", () => {
    expect(formatCurrency(8400, "USD", { fromMinor: true })).toBe("$84.00");
  });

  it("hides decimals when asked", () => {
    expect(formatCurrency(84, "USD", { hideDecimals: true })).toBe("$84");
  });
});

describe("formatNumber", () => {
  it("groups thousands", () => {
    expect(formatNumber(1234567)).toBe("1,234,567");
  });
});

describe("formatDate", () => {
  it("formats a date in medium style", () => {
    // Use a fixed UTC date; medium style is locale-stable for en-US
    const out = formatDate("2026-05-18T12:00:00Z", { dateStyle: "medium" }, "en-US");
    expect(out).toMatch(/May 18, 2026/);
  });
});
