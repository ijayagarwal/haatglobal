"use server";

/**
 * B2B onboarding wizard action — Plan P5.C017.
 *
 * Saves the sourcing interests + flips `onboardingCompletedAt` so
 * the dashboard stops nudging + sellers see "ready buyer" instead
 * of "still finishing setup" on RFQs from this account.
 *
 * Buyer can re-run the wizard any time from /business/profile;
 * we upsert the JSON blob.
 */

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { type B2BSourcingInterests, b2bProfiles } from "@/lib/db/schema";
import { log } from "@/lib/log";

export type OnboardingState = {
  ok: boolean;
  message?: string;
};

const QUANTITY_BANDS = ["small", "medium", "large", "container"] as const;

const schema = z.object({
  categories: z.array(z.string().min(1)).min(1, "Pick at least one category."),
  typicalQuantityBand: z.enum(QUANTITY_BANDS),
  targetMarkets: z.array(z.string().length(2)).min(1, "Pick at least one country you sell into."),
  notes: z.string().max(1_000).optional(),
});

export async function saveOnboarding(
  _prev: OnboardingState | undefined,
  form: FormData,
): Promise<OnboardingState> {
  const profile = await requireB2BBuyer("/business/onboarding");

  const parsed = schema.safeParse({
    categories: form.getAll("categories").map(String).filter(Boolean),
    typicalQuantityBand: form.get("typicalQuantityBand"),
    targetMarkets: form
      .getAll("targetMarkets")
      .map(String)
      .filter((v) => v.length === 2)
      .map((v) => v.toUpperCase()),
    notes: form.get("notes") ?? undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the wizard answers.",
    };
  }

  const interests: B2BSourcingInterests = {
    categories: parsed.data.categories,
    typicalQuantityBand: parsed.data.typicalQuantityBand,
    targetMarkets: parsed.data.targetMarkets,
    notes: parsed.data.notes,
  };

  await db
    .update(b2bProfiles)
    .set({
      sourcingInterests: interests,
      onboardingCompletedAt: new Date(),
    })
    .where(eq(b2bProfiles.userId, profile.id));

  log.info({ userId: profile.id }, "b2b onboarding completed");
  redirect("/b2b");
}

export const B2B_QUANTITY_BANDS = QUANTITY_BANDS;
