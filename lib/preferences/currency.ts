import "server-only";

/**
 * Currency preference resolution (server).
 *
 * Precedence: explicit cookie (user override) → the buyer's location
 * (chosen destination cookie, else edge-detected country) → GBP. We
 * localise to the visitor's country: US → USD, India → INR, UK → GBP, the
 * eurozone → EUR, and so on. GBP is the fallback only when we can't tell
 * where the buyer is. (An India → INR view is now on by design — earlier
 * the export-only framing suppressed it, which made every Indian visitor
 * see GBP.) The picker stays free; the buyer can switch to any currency.
 *
 * Read server-side so SSR price rendering uses the right currency on the
 * first paint (no flash). The cookie is the canonical store.
 */

import { cookies } from "next/headers";
import { currencyForCountry, detectCountry } from "@/lib/geo/detect";
import { type Currency, SUPPORTED_CURRENCIES } from "@/lib/i18n/config";

export const CURRENCY_COOKIE = "haat_currency";
export const COUNTRY_COOKIE = "haat_country";

const DEFAULT_CURRENCY: Currency = "GBP";

function isSupported(value: string | undefined): value is Currency {
  return !!value && (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

/** Resolve the active currency for this request. */
export async function resolveCurrency(): Promise<Currency> {
  const store = await cookies();
  const fromCookie = store.get(CURRENCY_COOKIE)?.value;
  if (isSupported(fromCookie)) return fromCookie;

  // No explicit currency choice → localise by the buyer's location: their
  // chosen destination (country cookie) first, else the edge-detected
  // country. Show that country's local currency (INR for India included);
  // fall back to GBP only when location is unknown or unsupported.
  const country = store.get(COUNTRY_COOKIE)?.value ?? (await detectCountry());
  if (country) {
    const derived = currencyForCountry(country);
    if (isSupported(derived)) return derived;
  }
  return DEFAULT_CURRENCY;
}
