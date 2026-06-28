"use server";

/**
 * Preference Server Actions — set the currency / destination-country cookies
 * (and later, sync to the authed user's profile). One year, lax, httpOnly
 * off so the client can also read for instant UI if needed.
 */

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { currencyForCountry } from "@/lib/geo/detect";
import { type Currency, SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { SUPPORTED_DESTINATIONS } from "./country";
import { COUNTRY_COOKIE, CURRENCY_COOKIE } from "./currency";

const ONE_YEAR = 60 * 60 * 24 * 365;

export async function setCurrency(currency: string): Promise<void> {
  if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(currency)) return;
  const store = await cookies();
  store.set(CURRENCY_COOKIE, currency as Currency, {
    maxAge: ONE_YEAR,
    sameSite: "lax",
    path: "/",
  });
  // Re-render server components so prices reformat in the new currency.
  revalidatePath("/", "layout");
}

/**
 * Set the buyer's destination country. Accepts the landed-cost corridors
 * (incl. India) plus an "Other" escape hatch for buyers elsewhere. Drives
 * the landed cost the product page renders.
 *
 * Picking a country here ALSO sets the display currency to that country's
 * local currency (US→USD, IN→INR, FR→EUR…); "Other"/out-of-list shows USD.
 * So choosing a destination in the header switches prices into the right
 * currency in one step. The buyer can still override via the currency
 * picker afterwards — that just overwrites the same cookie.
 */
const SETTABLE_COUNTRIES = [...SUPPORTED_DESTINATIONS, "OTHER"] as const;

export async function setCountry(country: string): Promise<void> {
  const upper = country.toUpperCase();
  if (!(SETTABLE_COUNTRIES as readonly string[]).includes(upper)) return;
  const store = await cookies();
  store.set(COUNTRY_COOKIE, upper, {
    maxAge: ONE_YEAR,
    sameSite: "lax",
    path: "/",
  });

  // Sync the display currency to the chosen destination. currencyForCountry
  // maps "OTHER" (and any unknown code) to USD, India to INR, the rest to
  // their locals — all of which are supported, but we guard regardless.
  const derived = currencyForCountry(upper);
  if ((SUPPORTED_CURRENCIES as readonly string[]).includes(derived)) {
    store.set(CURRENCY_COOKIE, derived as Currency, {
      maxAge: ONE_YEAR,
      sameSite: "lax",
      path: "/",
    });
  }

  revalidatePath("/", "layout");
}
