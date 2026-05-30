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

export async function resolveCountry(): Promise<string | null> {
  const store = await cookies();
  const fromCookie = store.get(COUNTRY_COOKIE)?.value;
  if (fromCookie && /^[A-Z]{2}$/.test(fromCookie)) return fromCookie;
  return detectCountry();
}
