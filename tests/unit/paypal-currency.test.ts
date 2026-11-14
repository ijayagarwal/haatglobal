import { describe, expect, it } from "vitest";
import { paypalSettlementCurrency } from "@/lib/checkout/paypal-currency";
import { SUPPORTED_CURRENCIES } from "@/lib/i18n/config";

describe("paypalSettlementCurrency", () => {
  it("keeps every currency PayPal accepts for a cross-border payment", () => {
    for (const c of ["USD", "EUR", "GBP", "CAD", "AUD", "SGD"] as const) {
      expect(paypalSettlementCurrency(c)).toBe(c);
    }
  });

  it("settles INR and AED in USD (PayPal rejects them: CURRENCY_NOT_SUPPORTED)", () => {
    expect(paypalSettlementCurrency("INR")).toBe("USD");
    expect(paypalSettlementCurrency("AED")).toBe("USD");
  });

  it("returns a currency PayPal accepts for every currency haat displays", () => {
    const accepted = new Set(["USD", "EUR", "GBP", "CAD", "AUD", "SGD"]);
    for (const c of SUPPORTED_CURRENCIES) {
      expect(accepted.has(paypalSettlementCurrency(c))).toBe(true);
    }
  });
});
