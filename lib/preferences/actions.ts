"use server";

/**
 * Preference Server Actions — set the currency cookie (and later, sync to the
 * authed user's preferred_currency). One year, lax, httpOnly off so the client
 * can also read it for instant UI if needed.
 */

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { type Currency, SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { CURRENCY_COOKIE } from "./currency";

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
