/**
 * Pure formatter tests for customs-doc generation — Plan P4.C055.
 *
 * The PDF renderers themselves are integration-heavy (they instantiate
 * @react-pdf/renderer's font cache + stream pipeline) and live behind
 * `server-only`. What's worth deterministic coverage is the format
 * surface: the carrier reads paise as rupees, kg/g rendering, line
 * subtotal math, and the filename scheme.
 */

import { describe, expect, it } from "vitest";
import {
  certificateOfOriginFilename,
  commercialInvoiceFilename,
  formatDateIso,
  formatInr,
  formatWeightG,
  lineSubtotalInrMinor,
  packingListFilename,
  totalLineQty,
} from "@/lib/docs/format";
import type { CustomsDocInput } from "@/lib/docs/types";

const sample: CustomsDocInput = {
  orderNumber: "HAT-2026-001247",
  placedAt: new Date("2026-06-01T10:00:00Z"),
  shipTo: {
    fullName: "Buyer",
    line1: "1 Test Lane",
    city: "Brooklyn",
    region: "NY",
    postalCode: "11201",
    country: "US",
  },
  shipFrom: {
    businessName: "Priya Sharma",
    city: "Varanasi",
    state: "UP",
    pincode: "221001",
    country: "IN",
  },
  lines: [
    {
      titleSnapshot: "Banarasi shawl",
      qty: 1,
      weightG: 480,
      hsCode: "621410",
      unitPriceInrMinor: 24_000_00,
    },
    {
      titleSnapshot: "Pashmina stole",
      qty: 2,
      weightG: 250,
      hsCode: "621420",
      unitPriceInrMinor: 12_000_00,
    },
  ],
  totals: {
    subtotalInrMinor: 24_000_00 + 2 * 12_000_00,
    shippingInrMinor: 0,
    totalInrMinor: 24_000_00 + 2 * 12_000_00,
  },
  shipment: {
    carrier: "dhl",
    awb: "DHL123",
    totalWeightG: 980,
  },
};

describe("formatInr", () => {
  it("converts paise → rupees with Indian-grouping notation", () => {
    // 24_000_00 paise = 24,000 rupees
    expect(formatInr(24_000_00)).toBe("24,000.00");
    expect(formatInr(1_00)).toBe("1.00");
  });

  it("renders zero cleanly", () => {
    expect(formatInr(0)).toBe("0.00");
  });

  it("rounds to 2 decimals", () => {
    // 199 paise = ₹1.99
    expect(formatInr(199)).toBe("1.99");
  });

  it("uses Indian grouping (lakhs, crores), not Western", () => {
    // 1_00_00_000 paise = ₹1,00,000 — one lakh
    expect(formatInr(1_00_00_000)).toBe("1,00,000.00");
  });
});

describe("formatDateIso", () => {
  it("renders YYYY-MM-DD (no timezone slippage)", () => {
    expect(formatDateIso(new Date("2026-06-01T10:00:00Z"))).toBe("2026-06-01");
  });
});

describe("formatWeightG", () => {
  it("renders ≥1000g as kg with 2 decimals", () => {
    expect(formatWeightG(1500)).toBe("1.50 kg");
    expect(formatWeightG(1000)).toBe("1.00 kg");
  });

  it("renders <1000g as integer grams", () => {
    expect(formatWeightG(480)).toBe("480 g");
    expect(formatWeightG(1)).toBe("1 g");
  });
});

describe("lineSubtotalInrMinor", () => {
  it("multiplies unit price by qty", () => {
    const first = sample.lines[0];
    const second = sample.lines[1];
    if (!first || !second) throw new Error("fixture missing lines");
    expect(lineSubtotalInrMinor(first)).toBe(24_000_00);
    expect(lineSubtotalInrMinor(second)).toBe(24_000_00);
  });
});

describe("totalLineQty", () => {
  it("sums qty across lines", () => {
    expect(totalLineQty(sample)).toBe(3);
  });

  it("returns 0 for an empty lines array", () => {
    expect(totalLineQty({ ...sample, lines: [] })).toBe(0);
  });
});

describe("filename helpers", () => {
  it("commercial invoice uses the order number", () => {
    expect(commercialInvoiceFilename("HAT-2026-001247")).toBe(
      "commercial-invoice-HAT-2026-001247.pdf",
    );
  });

  it("packing list", () => {
    expect(packingListFilename("HAT-2026-001247")).toBe("packing-list-HAT-2026-001247.pdf");
  });

  it("certificate of origin", () => {
    expect(certificateOfOriginFilename("HAT-2026-001247")).toBe(
      "certificate-of-origin-HAT-2026-001247.pdf",
    );
  });
});
