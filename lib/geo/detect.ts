import "server-only";

/**
 * Geo detection: edge/CDN headers first, then the visitor's IP.
 *
 * Vercel sets x-vercel-ip-country; Cloudflare sets cf-ipcountry. The AWS host
 * has neither, so the IP its proxy stamps (x-real-ip) is looked up in a local
 * GeoIP database (lib/geo/ip-country.ts). Locally none of these exist and
 * callers fall back to their default.
 *
 * Returns an ISO-3166 alpha-2 code (uppercase) or null.
 */

import { headers } from "next/headers";
import { env } from "@/lib/env";
import { countryForIp, DEFAULT_GEOIP_DB_PATH } from "./ip-country";
import { countryFromHeaders } from "./request-country";

export async function detectCountry(): Promise<string | null> {
  const h = await headers();
  // CDN header when present (x-country is the testing override), else the
  // GeoIP database on hosts without one (lib/geo/request-country).
  return countryFromHeaders(h, (ip) =>
    countryForIp(ip, env.GEOIP_DB_PATH ?? DEFAULT_GEOIP_DB_PATH),
  );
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
