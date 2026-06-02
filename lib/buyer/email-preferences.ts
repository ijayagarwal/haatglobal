"use server";

/**
 * Email preferences action — Plan P5.C069.
 *
 * Surfaces the three buyer-controllable opt-ins:
 *   • marketingOptIn   — newsletter digest
 *   • priceDropOptIn   — wishlist price-drop alerts
 *   • backInStockOptIn — sold-out-variant return alerts
 *
 * Transactional emails (order confirmations, contract events) are
 * legally exempt + not exposed here. Saving submits the whole form
 * (radio-style booleans) so we never end up with a half-saved set.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

export type EmailPrefsState = {
  ok: boolean;
  message?: string;
};

const schema = z.object({
  marketingOptIn: z.coerce.boolean(),
  priceDropOptIn: z.coerce.boolean(),
  backInStockOptIn: z.coerce.boolean(),
});

export async function saveEmailPreferences(
  _prev: EmailPrefsState | undefined,
  form: FormData,
): Promise<EmailPrefsState> {
  const profile = await requireUser("/account/email-preferences");

  const parsed = schema.safeParse({
    // Checkboxes only appear in FormData when checked, so absence
    // == false. The radios shipped from the form encode an explicit
    // true/false via hidden inputs, so parsing both shapes is safe.
    marketingOptIn: form.get("marketingOptIn") === "true",
    priceDropOptIn: form.get("priceDropOptIn") === "true",
    backInStockOptIn: form.get("backInStockOptIn") === "true",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Couldn't save your preferences.",
    };
  }

  try {
    await db.update(users).set(parsed.data).where(eq(users.id, profile.id));
  } catch (err) {
    captureException(err, { area: "buyer", action: "email-prefs", userId: profile.id });
    return { ok: false, message: "Couldn't save — please try again." };
  }

  log.info({ userId: profile.id, ...parsed.data }, "buyer email preferences updated");

  revalidatePath("/account/email-preferences");
  return { ok: true, message: "Preferences saved." };
}
