/**
 * GSTR-8 CSV encoder — Plan P4.C080.
 *
 * Covers the RFC 4180 escaping contract + the rupee rendering so
 * a CA-side reconcile against the GSTN portal doesn't get tripped
 * up by a comma in a future GSTIN field.
 */

import { describe, expect, it } from "vitest";
import { GSTR8_CSV_HEADER, rowsToCsv, toGstr8Row } from "@/lib/tax/gstr8";

const sampleLedger = {
  taxableInrMinor: 50_000,
  tcsInrMinor: 500,
  sellerGstinSnapshot: "07AABCU9603R1ZX",
  sellerId: "11111111-2222-3333-4444-555555555555",
  accruedAt: new Date("2026-06-01T10:00:00Z"),
};

describe("toGstr8Row", () => {
  it("renders paise → rupees with 2 decimals", () => {
    const row = toGstr8Row({
      ledger: sampleLedger,
      orderNumber: "HAT-2026-001247",
      destinationCountry: "US",
    });
    expect(row.taxableInr).toBe("500.00");
    expect(row.tcsInr).toBe("5.00");
  });

  it("date is YYYY-MM-DD UTC", () => {
    const row = toGstr8Row({
      ledger: sampleLedger,
      orderNumber: "HAT-2026-001247",
      destinationCountry: "US",
    });
    expect(row.supplyDate).toBe("2026-06-01");
  });

  it("missing GSTIN snapshot renders as empty string", () => {
    const row = toGstr8Row({
      ledger: { ...sampleLedger, sellerGstinSnapshot: null },
      orderNumber: "HAT-2026-001247",
      destinationCountry: "US",
    });
    expect(row.sellerGstin).toBe("");
  });
});

describe("rowsToCsv", () => {
  it("emits the header on line 1", () => {
    const csv = rowsToCsv([]);
    expect(csv.split("\r\n")[0]).toBe(GSTR8_CSV_HEADER.join(","));
  });

  it("emits one row per input + a trailing CRLF", () => {
    const csv = rowsToCsv([
      toGstr8Row({
        ledger: sampleLedger,
        orderNumber: "HAT-2026-001247",
        destinationCountry: "US",
      }),
    ]);
    const lines = csv.split("\r\n");
    expect(lines).toHaveLength(3); // header + row + trailing ""
    expect(lines[2]).toBe("");
  });

  it("escapes commas + quotes per RFC 4180", () => {
    const csv = rowsToCsv([
      toGstr8Row({
        ledger: {
          ...sampleLedger,
          sellerGstinSnapshot: 'odd "name", with comma',
        },
        orderNumber: "HAT-2026-001247",
        destinationCountry: "US",
      }),
    ]);
    // The escaped field should be `"odd ""name"", with comma"`.
    expect(csv).toContain('"odd ""name"", with comma"');
  });
});
