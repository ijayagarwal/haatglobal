/**
 * Country from the visitor's IP address, for hosts with no CDN country
 * header (the AWS host since 2026-11-14 — Vercel's x-vercel-ip-country went
 * with Vercel, and every new visitor was shown GBP).
 *
 * Reads DB-IP's free "IP to Country Lite" database (CC BY 4.0; credited on
 * the privacy page) from GEOIP_DB_PATH. The host refreshes the file monthly
 * (infra/aws/deploy-app.mjs installs the timer). The reader is loaded once,
 * re-checked at most every 10 minutes, and reloaded when the file changes.
 * No file, a bad file or an unknown address → null, and callers fall back to
 * their default, so the site never depends on the database being present.
 *
 * Node runtime only (node:fs): imported by proxy.ts and lib/geo/detect.ts.
 */

import { readFileSync, statSync } from "node:fs";
import { type CountryResponse, Reader } from "mmdb-lib";

export const DEFAULT_GEOIP_DB_PATH = "/opt/haat/geo/country.mmdb";
const RECHECK_MS = 10 * 60 * 1000;

let reader: Reader<CountryResponse> | null = null;
let loadedMtimeMs = -1;
let checkedAt = 0;

function currentReader(path: string): Reader<CountryResponse> | null {
  const now = Date.now();
  if (now - checkedAt < RECHECK_MS) return reader;
  checkedAt = now;
  try {
    const { mtimeMs } = statSync(path);
    if (!reader || mtimeMs !== loadedMtimeMs) {
      reader = new Reader<CountryResponse>(readFileSync(path));
      loadedMtimeMs = mtimeMs;
    }
  } catch {
    reader = null;
    loadedMtimeMs = -1;
  }
  return reader;
}

/** ISO-3166 alpha-2 country for an IP address, or null. */
export function countryForIp(
  ip: string | null | undefined,
  path: string = DEFAULT_GEOIP_DB_PATH,
): string | null {
  if (!ip || ip === "unknown") return null;
  const r = currentReader(path);
  if (!r) return null;
  try {
    const code = r.get(ip.trim())?.country?.iso_code;
    return code && /^[A-Z]{2}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** Test hook: forget the loaded database. */
export function resetIpCountryCache(): void {
  reader = null;
  loadedMtimeMs = -1;
  checkedAt = 0;
}
