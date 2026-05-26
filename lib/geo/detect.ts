import "server-only";

/**
 * Geo detection from edge/CDN headers.
 *
 * Vercel sets x-vercel-ip-country; Cloudflare sets cf-ipcountry. Locally these
 * are absent, so we fall back to a default. A real IP→country lookup service
 * can swap in behind this function later (it's the only call site).
 *
 * Returns an ISO-3166 alpha-2 code (uppercase) or null.
 */

import { headers } from "next/headers";

export async function detectCountry(): Promise<string | null> {
  const h = await headers();
  const country =
    h.get("x-vercel-ip-country") ??
    h.get("cf-ipcountry") ??
    h.get("x-country") ?? // generic override for testing
    null;
  if (!country || country === "XX") return null;
  return country.toUpperCase();
}

/** Country → default selling currency. Unknown → USD (global default). */
const COUNTRY_CURRENCY: Record<string, string> = {
  US: "USD",
  IN: "INR",
  GB: "GBP",
  AE: "AED",
  CA: "CAD",
  AU: "AUD",
  SG: "SGD",
  // Eurozone (common haat markets)
  DE: "EUR",
  FR: "EUR",
  ES: "EUR",
  IT: "EUR",
  NL: "EUR",
  IE: "EUR",
  PT: "EUR",
  AT: "EUR",
  BE: "EUR",
};

export function currencyForCountry(country: string | null): string {
  if (!country) return "USD";
  return COUNTRY_CURRENCY[country] ?? "USD";
}
