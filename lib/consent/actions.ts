"use server";

/**
 * Cookie consent server actions — Plan P4.C078.
 *
 * `recordConsent` writes the consent cookie + revalidates the
 * root layout so the banner disappears on the next paint.
 */

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  acceptAll,
  CONSENT_COOKIE_MAX_AGE_SECONDS,
  CONSENT_COOKIE_NAME,
  rejectAll,
  serialiseConsent,
} from "./cookie";

const recordSchema = z.object({
  preset: z.enum(["accept_all", "reject_all", "custom"]),
  analytics: z.coerce.boolean().optional(),
  marketing: z.coerce.boolean().optional(),
});

export async function recordConsent(
  _prev: unknown,
  form: FormData,
): Promise<{ ok: boolean; message?: string }> {
  const parsed = recordSchema.safeParse({
    preset: form.get("preset"),
    analytics: form.get("analytics") === "on",
    marketing: form.get("marketing") === "on",
  });
  if (!parsed.success) {
    return { ok: false, message: "Invalid consent submission." };
  }

  const choice =
    parsed.data.preset === "accept_all"
      ? acceptAll()
      : parsed.data.preset === "reject_all"
        ? rejectAll()
        : {
            decidedAt: new Date().toISOString(),
            analytics: parsed.data.analytics ?? false,
            marketing: parsed.data.marketing ?? false,
          };

  const store = await cookies();
  store.set({
    name: CONSENT_COOKIE_NAME,
    value: serialiseConsent(choice),
    httpOnly: false, // analytics scripts read this client-side
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: CONSENT_COOKIE_MAX_AGE_SECONDS,
    path: "/",
  });

  revalidatePath("/");
  return { ok: true };
}
