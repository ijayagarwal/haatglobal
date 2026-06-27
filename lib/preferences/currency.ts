import "server-only";

/**
 * Currency preference resolution (server).
 *
 * Precedence: explicit cookie (user override) → user-selected country's
 * currency (never INR) → GBP. haat is an export-only storefront, so the
 * default a new visitor sees is a global currency (GBP), never INR — even
 * from an Indian IP. The picker stays free; the buyer can switch to any
 * supported currency, INR included.
 *
 * Read server-side so SSR price rendering uses the right currency on the
 * first paint (no flash). The cookie is the canonical store.
 */

import { cookies } from "next/headers";
import { currencyForCountry } from "@/lib/geo/detect";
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

  // No explicit currency choice. If the buyer has explicitly picked a
  // country, honour its local currency (US→USD, FR→EUR, …) — but never
  // auto-show INR. Otherwise default to GBP. We deliberately don't IP-detect
  // here: an India IP must still see the global default, not rupees.
  const country = store.get(COUNTRY_COOKIE)?.value;
  if (country) {
    const derived = currencyForCountry(country);
    if (isSupported(derived) && derived !== "INR") return derived;
  }
  return DEFAULT_CURRENCY;
}
