"use server";

/**
 * Account settings server actions (P3.C086).
 *
 *   updateProfileSettings — name, locale, marketing opt-in.
 *
 * Currency + destination country also live in user-preferences, but they
 * are stored in cookies (resolved by `lib/preferences/{currency,country}.ts`)
 * because they need to drive SSR before sign-in. The settings page surfaces
 * the same cookie-backed values and writes them through the existing
 * `setCurrency` / `setCountry` actions — no separate write here.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";

const inputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120, "That name is too long"),
  locale: z.enum(["en"]), // hi/ar/fr/de/es land in Phase 1.5+
  marketingOptIn: z.boolean(),
});

export type UpdateProfileResult = { ok: true } | { ok: false; reason: "invalid"; message: string };

export async function updateProfileSettings(input: unknown): Promise<UpdateProfileResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid",
      message: parsed.error.issues[0]?.message ?? "Something looked off — try again.",
    };
  }
  const profile = await requireUser("/account/settings");
  await db
    .update(users)
    .set({
      name: parsed.data.name,
      locale: parsed.data.locale,
      marketingOptIn: parsed.data.marketingOptIn,
    })
    .where(eq(users.id, profile.id));
  revalidatePath("/account/settings");
  revalidatePath("/account");
  return { ok: true };
}
