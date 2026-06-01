/**
 * Pure formatters for the customs docs — Plan P4.C051-055.
 *
 * Lives in its own module so unit tests don't pull React PDF
 * (which is server-only via node fs streams under the hood).
 */

import type { CustomsDocInput } from "./types";

export function formatInr(minor: number): string {
  // Customs docs render INR amounts in plain Indian-grouping notation
  // (no symbol — carriers care about the number, not the glyph).
  // Math is in minor units (paise) — divide by 100 for rupees.
  const rupees = minor / 100;
  return rupees.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDateIso(d: Date): string {
  // ISO date (YYYY-MM-DD) — carrier-friendly across locales.
  return d.toISOString().slice(0, 10);
}

export function formatWeightG(grams: number): string {
  if (grams >= 1000) {
    const kg = grams / 1000;
    return `${kg.toFixed(2)} kg`;
  }
  return `${grams} g`;
}

export function lineSubtotalInrMinor(line: CustomsDocInput["lines"][number]): number {
  return line.unitPriceInrMinor * line.qty;
}

export function totalLineQty(input: CustomsDocInput): number {
  return input.lines.reduce((s, l) => s + l.qty, 0);
}

/**
 * Doc filenames — stable + URL-safe. The order number is the
 * disambiguator; one order = one set of three docs at MVP.
 */
export function commercialInvoiceFilename(orderNumber: string): string {
  return `commercial-invoice-${orderNumber}.pdf`;
}

export function packingListFilename(orderNumber: string): string {
  return `packing-list-${orderNumber}.pdf`;
}

export function certificateOfOriginFilename(orderNumber: string): string {
  return `certificate-of-origin-${orderNumber}.pdf`;
}
