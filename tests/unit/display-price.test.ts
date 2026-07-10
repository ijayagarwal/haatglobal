/**
 * Display-price helpers — the one list-price formula shared by the product
 * card, the product-page headline, the mobile buy bar, JSON-LD, and the
 * merchant feed. These tests lock the contract that browse and detail
 * always show the same number.
 */

import { describe, expect, it } from "vitest";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import { formatCurrency } from "@/lib/i18n/format";
import {
  formatListPrice,
  formatShippingFrom,
  SHIPPING_FROM_INR_MINOR,
} from "@/lib/pricing/display-price";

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
  it("is ₹250 for INR buyers", () => {
    expect(SHIPPING_FROM_INR_MINOR).toBe(250_00);
    expect(formatShippingFrom("INR")).toBe("₹250");
  });

  it("converts the floor to the buyer's currency", () => {
    expect(formatShippingFrom("USD")).toBe(
      formatCurrency(convertInrMinor(250_00, "USD", staticFxSnapshot()), "USD", {
        fromMinor: true,
      }),
    );
  });
});
