"use server";

/**
 * /business/register submission — Plan P5.C016.
 *
 * Two cases:
 *   • Caller already has a haat account → upgrade users.type to
 *     b2b_buyer + create the b2b_profile row. The personal auth
 *     identity stays the same; the business identity layers on
 *     top.
 *   • Caller is logged out → magic-link signup with the buyer
 *     email; once they confirm, we land them at the onboarding
 *     wizard which finalises the b2b_profile row. (The magic-link
 *     route already exists; this action just creates the placeholder
 *     row keyed on the verified-email handle.)
 *
 * For both, businessEmail starts unverified — we send a verification
 * link to that address. Sellers don't see RFQs from unverified
 * businesses until the link is clicked.
 */

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { b2bProfiles, users } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";

export type RegisterState = {
  ok: boolean;
  message?: string;
};

const schema = z.object({
  businessName: z.string().min(2).max(120),
  country: z.string().length(2),
  registrationNumber: z.string().max(60).optional(),
  website: z
    .string()
    .url()
    .max(200)
    .optional()
    .or(z.literal(""))
    .transform((v) => v || undefined),
  businessEmail: z.string().email(),
});

export async function registerBusiness(
  _prev: RegisterState | undefined,
  form: FormData,
): Promise<RegisterState> {
  const parsed = schema.safeParse({
    businessName: form.get("businessName"),
    country: form.get("country"),
    registrationNumber: form.get("registrationNumber") ?? undefined,
    website: form.get("website") ?? undefined,
    businessEmail: form.get("businessEmail"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the business details.",
    };
  }

  const profile = await getProfile();
  if (!profile) {
    // Not signed in. We push them to /signup with a B2B nudge; the
    // full unauthenticated-signup → wizard flow lands when DGFT
    // verification ships (BACKLOG). For now, signed-in is the only
    // supported register path.
    return {
      ok: false,
      message: "Sign in or create a haat account first, then come back here.",
    };
  }

  try {
    await db.transaction(async (tx) => {
      // Flip user.type → b2b_buyer if not already.
      await tx.update(users).set({ type: "b2b_buyer" }).where(eq(users.id, profile.id));

      // Upsert the profile row by userId.
      const [existing] = await tx
        .select({ id: b2bProfiles.id })
        .from(b2bProfiles)
        .where(eq(b2bProfiles.userId, profile.id))
        .limit(1);

      if (existing) {
        await tx
          .update(b2bProfiles)
          .set({
            businessName: parsed.data.businessName,
            country: parsed.data.country.toUpperCase(),
            registrationNumber: parsed.data.registrationNumber ?? null,
            website: parsed.data.website ?? null,
            businessEmail: parsed.data.businessEmail,
            businessEmailVerifiedAt: null, // re-verify on email change
          })
          .where(eq(b2bProfiles.id, existing.id));
      } else {
        await tx.insert(b2bProfiles).values({
          userId: profile.id,
          businessName: parsed.data.businessName,
          country: parsed.data.country.toUpperCase(),
          registrationNumber: parsed.data.registrationNumber ?? null,
          website: parsed.data.website ?? null,
          businessEmail: parsed.data.businessEmail,
        });
      }
    });
  } catch (err) {
    captureException(err, { tags: { area: "b2b", action: "register" } });
    return { ok: false, message: "Could not save the business profile — please try again." };
  }

  // Email verification is BACKLOG (needs the Supabase magic-link
  // wiring against a non-auth address); the wizard nudges the buyer
  // to verify on next visit.
  log.info({ userId: profile.id }, "b2b profile registered");
  track({
    event: "signup_completed",
    distinctId: profile.id,
    properties: { surface: "b2b", method: "business_register" },
  });

  redirect("/business/onboarding");
}
