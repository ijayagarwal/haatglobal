"use server";

/**
 * Preference Server Actions — set the currency / destination-country cookies
 * (and later, sync to the authed user's profile). One year, lax, httpOnly
 * off so the client can also read for instant UI if needed.
 */

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { type Currency, SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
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
 * Set the buyer's destination country (ISO-3166 alpha-2). Drives the landed
 * cost the product page renders. Only accepts the eight destinations our
 * landed-cost engine supports today — others fall back to the geo cookie /
 * IP detect chain in `resolveCountry`.
 */
const SUPPORTED_DESTINATIONS = ["US", "GB", "AE", "CA", "AU", "SG", "DE", "FR"] as const;

export async function setCountry(country: string): Promise<void> {
  const upper = country.toUpperCase();
  if (!(SUPPORTED_DESTINATIONS as readonly string[]).includes(upper)) return;
  const store = await cookies();
  store.set(COUNTRY_COOKIE, upper, {
    maxAge: ONE_YEAR,
    sameSite: "lax",
    path: "/",
  });
  revalidatePath("/", "layout");
}
