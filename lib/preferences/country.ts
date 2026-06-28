import "server-only";

/**
 * Destination-country preference resolution (server).
 *
 * Precedence: explicit cookie (set by the buyer's manual override at
 * checkout — or the country picker in the nav once it lands) → edge
 * geo header (Vercel / Cloudflare) → null.
 *
 * The product page calls this server-side to compute landed cost, so
 * SSR gets the right number on first paint. The proxy in `proxy.ts`
 * seeds the cookie from the geo header on first visit so subsequent
 * requests skip the header read.
 *
 * Note: `lib/preferences/currency.ts` already reads the same cookie
 * (haat_country) as one input to its currency-default derivation. This
 * helper exists to surface the country independently — landed cost
 * needs it explicitly, currency derivation just uses it as a fallback.
 */

import { cookies } from "next/headers";
import { detectCountry } from "@/lib/geo/detect";
import { COUNTRY_COOKIE } from "./currency";

/**
 * Countries the marketplace will quote a landed cost for. Adding a country
 * here is a real switch — it changes header pills, shipping eligibility,
 * landed-cost engine output, sitemap regionality. Keep in sync with
 * lib/integrations/logistics/mock.ts TARIFFS.
 */
export const SUPPORTED_DESTINATIONS = [
  "US",
  "GB",
  "AE",
  "CA",
  "AU",
  "SG",
  "DE",
  "FR",
  "IN",
] as const;

export type SupportedDestination = (typeof SUPPORTED_DESTINATIONS)[number];

const SUPPORTED_SET = new Set<string>(SUPPORTED_DESTINATIONS);

/**
 * Codes the header country picker can display, including the "Other"
 * escape hatch — an out-of-list destination priced in USD. "Other" is NOT
 * a landed-cost corridor (it clamps to US for the engine); it exists only
 * so the picker can offer "ship elsewhere" and drive the display currency.
 */
const NAV_SET = new Set<string>([...SUPPORTED_DESTINATIONS, "OTHER"]);

/**
 * Resolve any country code at all — cookie → geo header → null. Useful when
 * a consumer wants to know the buyer's *actual* origin (e.g. localisation
 * defaults, language picks). Most pricing / shipping code wants
 * `resolveSupportedDestination()` instead.
 */
export async function resolveCountry(): Promise<string | null> {
  const store = await cookies();
  const fromCookie = store.get(COUNTRY_COOKIE)?.value;
  if (fromCookie && /^[A-Z]{2}$/.test(fromCookie)) return fromCookie;
  return detectCountry();
}

/**
 * Resolve the buyer's destination clamped to a supported corridor.
 *
 * This is the SINGLE source the storefront should agree on: the header
 * pill, the product page's landed-cost call, the cart bundle quote, the
 * checkout address default — all read this so they can't disagree about
 * where the buyer is shipping to. If the raw detected/cookie value isn't
 * in SUPPORTED_DESTINATIONS, falls back to "US" (the bulk of MVP demand).
 */
export async function resolveSupportedDestination(): Promise<SupportedDestination> {
  const raw = await resolveCountry();
  return raw && SUPPORTED_SET.has(raw) ? (raw as SupportedDestination) : "US";
}

/**
 * Resolve the value the header pill should display. Reads the raw cookie
 * directly so the picker can show "Other" (or any header option) the buyer
 * chose, rather than snapping to the clamped landed-cost corridor. Falls
 * back to `resolveSupportedDestination()` when no header choice is on file.
 */
export async function resolveNavDestination(): Promise<string> {
  const store = await cookies();
  const fromCookie = store.get(COUNTRY_COOKIE)?.value;
  if (fromCookie && NAV_SET.has(fromCookie)) return fromCookie;
  return resolveSupportedDestination();
}
