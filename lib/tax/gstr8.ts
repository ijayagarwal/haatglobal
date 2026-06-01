/**
 * GSTR-8 export — Plan P4.C077.
 *
 * GSTR-8 is the monthly return e-commerce operators file under the
 * Indian GST regime. Statement of supplies effected through the
 * operator + TCS collected.
 *
 * Real GSTN filing is a JSON upload through the GSTN portal with a
 * specific schema (HSN summary, table 3, etc.). For MVP we generate
 * a CSV that ops downloads + uploads manually (or hands to a CA).
 * The CSV columns are derived from the table 3 of GSTR-8 plus the
 * fields a CA needs to reconcile.
 *
 * Pure module: row-builder + CSV-encoder live here; the DB query +
 * the route handler are in `lib/admin/gstr8.ts` + the admin page.
 */

import type { TaxLedgerEntry } from "@/lib/db/schema";

export type Gstr8Row = {
  /** Order number — internal correlation. */
  orderNumber: string;
  /** Date of supply (order placed, YYYY-MM-DD UTC). */
  supplyDate: string;
  /** Seller GSTIN at order time, or empty string. */
  sellerGstin: string;
  /** Seller's id — internal correlation. */
  sellerId: string;
  /** Taxable value in INR (₹.PP), pre-fee. */
  taxableInr: string;
  /** TCS at 1%, INR (₹.PP). */
  tcsInr: string;
  /** Buyer's destination country (ISO-3166 alpha-2). */
  destinationCountry: string;
};

export const GSTR8_CSV_HEADER = [
  "order_number",
  "supply_date",
  "seller_gstin",
  "seller_id",
  "taxable_inr",
  "tcs_inr",
  "destination_country",
] as const;

/**
 * Convert a tax_ledger row + decorative fields to a CSV-row record.
 * The `taxableInr` + `tcsInr` columns are rendered with two decimals
 * (rupees) because GSTN's CSV format expects ₹.PP — not paise.
 */
export function toGstr8Row(input: {
  ledger: Pick<
    TaxLedgerEntry,
    "taxableInrMinor" | "tcsInrMinor" | "sellerGstinSnapshot" | "sellerId" | "accruedAt"
  >;
  orderNumber: string;
  destinationCountry: string;
}): Gstr8Row {
  return {
    orderNumber: input.orderNumber,
    supplyDate: input.ledger.accruedAt.toISOString().slice(0, 10),
    sellerGstin: input.ledger.sellerGstinSnapshot ?? "",
    sellerId: input.ledger.sellerId ?? "",
    taxableInr: minorToRupees(Number(input.ledger.taxableInrMinor)),
    tcsInr: minorToRupees(Number(input.ledger.tcsInrMinor)),
    destinationCountry: input.destinationCountry,
  };
}

/**
 * Render rows as a single CSV string.
 *
 * CSV escaping: a field is wrapped in double quotes when it contains
 * a comma, quote, CR, or LF. Embedded quotes are doubled per RFC 4180.
 */
export function rowsToCsv(rows: Gstr8Row[]): string {
  const lines: string[] = [GSTR8_CSV_HEADER.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.orderNumber,
        row.supplyDate,
        row.sellerGstin,
        row.sellerId,
        row.taxableInr,
        row.tcsInr,
        row.destinationCountry,
      ]
        .map(escapeCsv)
        .join(","),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}

function escapeCsv(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function minorToRupees(minor: number): string {
  const rupees = minor / 100;
  return rupees.toFixed(2);
}
