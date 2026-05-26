"use server";

/**
 * Seller-onboarding Server Actions.
 *
 * Step 1 (account): create the auth user + a type=seller profile + the empty
 * sellers row, then advance to business basics. Email confirmation may be on
 * (project setting) — if so we still create the profile/seller rows and show
 * the confirm-email state; the seller can resume after confirming.
 */

import { redirect } from "next/navigation";
import type { AuthActionState } from "@/lib/auth/schemas";
import { ensureProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/auth/supabase-server";
import { sendWelcomeSellerEmail } from "@/lib/email/senders";
import { env } from "@/lib/env";
import { ensureSellerSetup } from "./onboarding";
import { sellerAccountSchema } from "./schemas";

const callbackUrl = `${env.NEXT_PUBLIC_APP_URL}/auth/callback`;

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
