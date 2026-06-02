/**
 * Pure CSV builder for seller analytics export — Plan P5.C074.
 *
 * Spec §17.3 wants spreadsheet-friendly: Excel-safe quoting (any
 * cell with comma / quote / newline gets wrapped in double quotes
 * with embedded quotes doubled), CRLF row terminators, ASCII
 * header. We hand the file as a single string and let the route
 * handler add the Content-Disposition header.
 */

import type { AnalyticsOverview, ProductAnalyticsRow } from "./analytics-queries";
import type { AnalyticsWindow } from "./analytics-window";

export type CsvInput = {
  window: AnalyticsWindow;
  overview: AnalyticsOverview;
  breakdown: ProductAnalyticsRow[];
};

export function buildAnalyticsCsv(input: CsvInput): string {
  const rows: string[][] = [];

  // ---- Header block — window + overview metrics ----
  rows.push(["haat seller analytics"]);
  rows.push(["Window", input.window.label]);
  rows.push(["Start", isoDate(input.window.start)]);
  rows.push(["End", isoDate(input.window.end)]);
  rows.push([]);
  rows.push(["Overview"]);
  rows.push(["Metric", "Value"]);
  rows.push(["Orders", String(input.overview.ordersInWindow)]);
  rows.push(["GMV (USD)", (input.overview.gmvUsdMinorInWindow / 100).toFixed(2)]);
  rows.push(["Lifetime views", String(input.overview.lifetimeViews)]);
  rows.push(["Conversion rate", pctOrDash(input.overview.conversionRate)]);
  rows.push(["On-time delivery rate", pctOrDash(input.overview.onTimeDeliveryRate)]);
  rows.push(["Refund rate", pctOrDash(input.overview.refundRate)]);
  rows.push(["RFQ win rate", pctOrDash(input.overview.rfqWinRate)]);
  rows.push(["RFQ accepted", String(input.overview.rfqAccepted)]);
  rows.push(["RFQ scored", String(input.overview.rfqTotalScored)]);
  rows.push([]);

  // ---- Per-product breakdown ----
  rows.push(["Per product"]);
  rows.push(["Product", "Views", "Orders", "GMV (USD)", "Conversion"]);
  for (const row of input.breakdown) {
    rows.push([
      row.titleEn,
      String(row.views),
      String(row.orders),
      (row.gmvUsdMinor / 100).toFixed(2),
      pctOrDash(row.conversion),
    ]);
  }

  return rows.map((cells) => cells.map(csvEscape).join(",")).join("\r\n");
}

/**
 * Filename the route handler hands to the browser. ISO date + short
 * window key keeps it sortable in the buyer's download folder.
 */
export function analyticsCsvFilename(window: AnalyticsWindow): string {
  return `haat-analytics-${window.key}-${isoDate(window.end)}.csv`;
}

/**
 * Wrap a cell in quotes when it contains a comma, quote, CR, or LF;
 * double any internal quotes. Standard RFC 4180 escaping.
 */
function csvEscape(cell: string): string {
  if (cell == null) return "";
  const s = String(cell);
  if (s.includes(",") || s.includes('"') || s.includes("\r") || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function isoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function pctOrDash(v: number | null): string {
  if (v == null) return "—";
  return `${(v * 100).toFixed(1)}%`;
}
