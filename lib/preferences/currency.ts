import "server-only";

/**
 * Currency preference resolution (server).
 *
 * Precedence: explicit cookie (user override) → the buyer's location
 * (chosen destination cookie, else edge-detected country) → GBP. We
 * localise: a US visitor sees USD, a UK visitor GBP, the eurozone EUR, and
 * so on — better than showing everyone GBP, and it's what lets a US/USD
 * Google Shopping feed match the page Google crawls. Two invariants hold:
 * we NEVER auto-show INR (an India visitor sees the global default, not
 * rupees), and GBP is the fallback whenever we can't tell where the buyer
 * is. The picker stays free; the buyer can switch to any currency, INR
 * included.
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
  // country. Show that country's local currency, but never auto-INR; fall
  // back to GBP when location is unknown or its currency isn't supported.
  const country = store.get(COUNTRY_COOKIE)?.value ?? (await detectCountry());
  if (country) {
    const derived = currencyForCountry(country);
    if (isSupported(derived) && derived !== "INR") return derived;
  }
  return DEFAULT_CURRENCY;
}
