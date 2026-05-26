import "server-only";

/**
 * Currency preference resolution (server).
 *
 * Precedence: explicit cookie (user override) → country-derived default →
 * USD. Read server-side so SSR price rendering uses the right currency on the
 * first paint (no flash). The cookie is the canonical store; authed users'
 * preferred_currency syncs to it on login (later).
 */

import { cookies } from "next/headers";
import { currencyForCountry, detectCountry } from "@/lib/geo/detect";
import { type Currency, SUPPORTED_CURRENCIES } from "@/lib/i18n/config";

export const CURRENCY_COOKIE = "haat_currency";
export const COUNTRY_COOKIE = "haat_country";

function isSupported(value: string | undefined): value is Currency {
  return !!value && (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

/** Resolve the active currency for this request. */
export async function resolveCurrency(): Promise<Currency> {
  const store = await cookies();
  const fromCookie = store.get(CURRENCY_COOKIE)?.value;
  if (isSupported(fromCookie)) return fromCookie;

  const country = store.get(COUNTRY_COOKIE)?.value ?? (await detectCountry());
  const derived = currencyForCountry(country);
  return isSupported(derived) ? derived : "USD";
}
