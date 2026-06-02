/**
 * Seller analytics CSV builder — Plan P5.C075.
 *
 * Pins RFC 4180 quoting + the row shape the seller's spreadsheet
 * tool reads. CSV exports are surprisingly fragile across Excel /
 * Numbers / Google Sheets — escape correctness is non-negotiable.
 */

import { describe, expect, it } from "vitest";
import { analyticsCsvFilename, buildAnalyticsCsv } from "@/lib/seller/analytics-csv";
import type { AnalyticsOverview, ProductAnalyticsRow } from "@/lib/seller/analytics-queries";
import type { AnalyticsWindow } from "@/lib/seller/analytics-window";

const window: AnalyticsWindow = {
  key: "30d",
  start: new Date("2026-05-21T00:00:00Z"),
  end: new Date("2026-06-20T00:00:00Z"),
  label: "Last 30 days",
};

const overview: AnalyticsOverview = {
  lifetimeViews: 1234,
  ordersInWindow: 42,
  gmvUsdMinorInWindow: 525_000,
  conversionRate: 0.034,
  onTimeDeliveryRate: 0.92,
  refundRate: 0.05,
  rfqWinRate: 0.25,
  rfqAccepted: 5,
  rfqTotalScored: 20,
};

const row = (overrides: Partial<ProductAnalyticsRow> = {}): ProductAnalyticsRow => ({
  productId: "p-1",
  slug: "banarasi-silk-wrap",
  titleEn: "Banarasi silk wrap",
  views: 980,
  orders: 21,
  gmvUsdMinor: 252_000,
  conversion: 0.0214,
  ...overrides,
});

describe("buildAnalyticsCsv", () => {
  it("starts with the haat header + window block", () => {
    const csv = buildAnalyticsCsv({ window, overview, breakdown: [row()] });
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("haat seller analytics");
    expect(lines[1]).toBe("Window,Last 30 days");
    expect(lines[2]).toBe("Start,2026-05-21");
    expect(lines[3]).toBe("End,2026-06-20");
  });

  it("emits the overview metrics with formatted USD + percentages", () => {
    const csv = buildAnalyticsCsv({ window, overview, breakdown: [] });
    expect(csv).toContain("Orders,42");
    expect(csv).toContain("GMV (USD),5250.00");
    expect(csv).toContain("Conversion rate,3.4%");
    expect(csv).toContain("On-time delivery rate,92.0%");
  });

  it("emits null percentages as the em-dash placeholder", () => {
    const csv = buildAnalyticsCsv({
      window,
      overview: { ...overview, conversionRate: null, refundRate: null },
      breakdown: [],
    });
    expect(csv).toContain("Conversion rate,—");
    expect(csv).toContain("Refund rate,—");
  });

  it("quotes a product title that contains a comma", () => {
    const csv = buildAnalyticsCsv({
      window,
      overview,
      breakdown: [row({ titleEn: "Block-print scarf, indigo" })],
    });
    expect(csv).toContain('"Block-print scarf, indigo"');
  });

  it("escapes embedded double quotes by doubling them", () => {
    const csv = buildAnalyticsCsv({
      window,
      overview,
      breakdown: [row({ titleEn: 'Tag-line: "honest" weave' })],
    });
    // Outer quotes wrap the cell; inner quotes are doubled.
    expect(csv).toContain('"Tag-line: ""honest"" weave"');
  });

  it("uses CRLF row terminators", () => {
    const csv = buildAnalyticsCsv({ window, overview, breakdown: [row()] });
    expect(csv).toContain("\r\n");
    // No bare LF anywhere except the CRLF pair.
    expect(csv).not.toMatch(/[^\r]\n/);
  });

  it("renders the per-product table with right-shaped columns", () => {
    const csv = buildAnalyticsCsv({
      window,
      overview,
      breakdown: [row({ orders: 7, gmvUsdMinor: 84_000, conversion: 0.0071 })],
    });
    expect(csv).toContain("Banarasi silk wrap,980,7,840.00,0.7%");
  });

  it("handles an empty breakdown without trailing junk", () => {
    const csv = buildAnalyticsCsv({ window, overview, breakdown: [] });
    expect(csv).toContain("Per product");
    expect(csv).toContain("Product,Views,Orders,GMV (USD),Conversion");
  });
});

describe("analyticsCsvFilename", () => {
  it("includes the window key + end date", () => {
    expect(analyticsCsvFilename(window)).toBe("haat-analytics-30d-2026-06-20.csv");
  });
});
