/**
 * Escrow release pure-helper tests — Plan P4.C020.
 *
 * The actual release function is thin DB glue; what's worth pinning
 * here is the summary function the cron + the payout job both consume.
 */

import { describe, expect, it } from "vitest";
import { summariseTotalsByCurrency } from "@/lib/escrow/release-summary";

describe("summariseTotalsByCurrency", () => {
  it("groups + sums amounts by currency code", () => {
    const totals = summariseTotalsByCurrency([
      { amountMinor: 300_00, currency: "USD" },
      { amountMinor: 150_00, currency: "USD" },
      { amountMinor: 95_00, currency: "EUR" },
    ]);
    expect(totals).toEqual({ USD: 450_00, EUR: 95_00 });
  });

  it("returns an empty object for an empty input", () => {
    expect(summariseTotalsByCurrency([])).toEqual({});
  });

  it("treats currency strings literally (USD ≠ usd)", () => {
    // The release function reads currency from the escrow_holds.currency
    // column, which createOrder writes as the canonical uppercase
    // ISO 4217 code. Anything else would be a data-integrity bug
    // earlier in the pipeline; the summary doesn't normalise.
    const totals = summariseTotalsByCurrency([
      { amountMinor: 100, currency: "USD" },
      { amountMinor: 100, currency: "usd" },
    ]);
    expect(totals).toEqual({ USD: 100, usd: 100 });
  });
});
