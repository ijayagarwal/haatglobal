"use server";

/**
 * Seller-onboarding Server Actions.
 *
 * Step 1 (account): create the auth user + a type=seller profile + the empty
 * sellers row, then advance to business basics. Email confirmation may be on
 * (project setting) — if so we still create the profile/seller rows and show
 * the confirm-email state; the seller can resume after confirming.
 *
 * Step 2 (business): save business name + type + location + primary category
 * + languages to the existing sellers row, then advance to identity.
 */

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import type { AuthActionState } from "@/lib/auth/schemas";
import { ensureProfile, requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/auth/supabase-server";
import { db } from "@/lib/db/client";
import { sellers } from "@/lib/db/schema";
import { sendWelcomeSellerEmail } from "@/lib/email/senders";
import { env } from "@/lib/env";
import { ensureSellerSetup } from "./onboarding";
import { sellerAccountSchema, sellerBusinessSchema } from "./schemas";

const callbackUrl = `${env.NEXT_PUBLIC_APP_URL}/auth/callback`;

/**
 * Envelope shape for seller onboarding Server Actions. Mirrors AuthActionState
 * but lives in this module so seller-specific field keys stay typed where
 * they're used.
 */
export type SellerActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};

export async function registerSeller(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = sellerAccountSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    acceptTerms: formData.get("acceptTerms") === "on",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors };
  }

  const { email, password } = parsed.data;
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { intent: "seller" },
      emailRedirectTo: `${callbackUrl}?next=${encodeURIComponent("/seller/signup/business")}`,
    },
  });

  if (error) return { ok: false, message: error.message };
  if (!data.user) return { ok: false, message: "Could not create your account. Try again." };

  await ensureProfile(data.user, { type: "seller" });
  await ensureSellerSetup(data.user.id);
  await sendWelcomeSellerEmail(email);

  if (data.session) {
    redirect("/seller/signup/business");
  }
  return {
    ok: true,
    message: "Check your email to confirm, then continue setting up your shop.",
  };
}

// ---------------------------------------------------------------------------
// Step 2 — Business basics
// ---------------------------------------------------------------------------

/**
 * Save the seller's business basics and advance to identity.
 *
 * Pre-conditions: the user is authenticated AND has a sellers row. The page
 * calls requireUser() + ensureSellerSetup() before rendering, so by the time
 * this Server Action runs both are guaranteed.
 *
 * Persists into the existing sellers row keyed by userId. The languages array
 * comes from FormData.getAll() because ChipMultiSelect emits one hidden input
 * per selected value.
 */
export async function saveBusinessBasics(
  _prev: SellerActionState,
  formData: FormData,
): Promise<SellerActionState> {
  const profile = await requireUser("/seller/signup/business");

  // formData.get returns null when a field is absent; coerce to "" so the
  // Zod string schemas hit their min(1) custom message rather than the
  // generic "Expected string, received null".
  const str = (k: string): string => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };
  const parsed = sellerBusinessSchema.safeParse({
    businessName: str("businessName"),
    businessType: str("businessType"),
    city: str("city"),
    state: str("state"),
    pincode: str("pincode"),
    categoryPrimary: str("categoryPrimary"),
    languagesSpoken: formData.getAll("languagesSpoken").map(String),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors };
  }

  const { businessName, businessType, city, state, pincode, categoryPrimary, languagesSpoken } =
    parsed.data;

  await db
    .update(sellers)
    .set({
      businessName,
      businessType,
      city,
      state,
      pincode,
      categoryPrimary,
      languagesSpoken,
    })
    .where(eq(sellers.userId, profile.id));

  redirect("/seller/signup/identity");
}
