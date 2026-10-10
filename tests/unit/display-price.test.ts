/**
 * Display-price helpers — the one list-price formula shared by the product
 * card, the product-page headline, the mobile buy bar, JSON-LD, and the
 * merchant feed. These tests lock the contract that browse and detail
 * always show the same number.
 */

import { describe, expect, it } from "vitest";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import { formatCurrency } from "@/lib/i18n/format";
import { formatListPrice, formatShippingFrom } from "@/lib/pricing/display-price";
import { DEFAULT_SHIPPING } from "@/lib/settings/schema";

describe("formatListPrice", () => {
  it("equals the product-card formula exactly (convert then format)", () => {
    const paise = 4_200_00; // ₹4,200
    for (const currency of ["INR", "USD", "GBP", "EUR"] as const) {
      expect(formatListPrice(paise, currency)).toBe(
        formatCurrency(convertInrMinor(paise, currency, staticFxSnapshot()), currency, {
          fromMinor: true,
        }),
      );
    }
  });

  it("INR shows whole rupees, others show decimals", () => {
    expect(formatListPrice(4_200_00, "INR")).toBe("₹4,200");
    expect(formatListPrice(4_200_00, "USD")).toMatch(/^\$\d/);
  });
});

describe("formatShippingFrom", () => {
  // The amount is the live rate card's first-500 g price to the buyer's
  // destination — never the old fixed ₹250, which matched no destination.
  it("formats a destination's base rate in the buyer's currency", () => {
    const usBase = DEFAULT_SHIPPING.rates.US.baseInr * 100;
    expect(formatShippingFrom("INR", usBase)).toBe("₹1,000");
    expect(formatShippingFrom("USD", usBase)).toBe(
      formatCurrency(convertInrMinor(usBase, "USD", staticFxSnapshot()), "USD", {
        fromMinor: true,
      }),
    );
  });

  it("no international destination starts below ₹700 on the launch card", () => {
    const intl = Object.entries(DEFAULT_SHIPPING.rates)
      .filter(([c]) => c !== "IN")
      .map(([, t]) => t.baseInr);
    expect(Math.min(...intl)).toBe(700);
  });
});
