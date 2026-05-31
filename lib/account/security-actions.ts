"use server";

/**
 * Account security server actions (P3.C088).
 *
 *   changePassword — Supabase Auth `updateUser({ password })`. Re-uses
 *                    the current session; if Supabase requires a recent
 *                    sign-in for password changes (per-project config),
 *                    that lives in the project's auth policy, not here.
 *   signOutEverywhere — Supabase `auth.signOut({ scope: 'global' })`,
 *                    invalidates every refresh token issued to this
 *                    user across devices.
 *
 * Listing active sessions per device is not exposed yet — Supabase's
 * `auth.admin.listSessionsByUser` requires the service-role key on the
 * server, and a dedicated UI for it is heavier than fits this stretch.
 * Tracked in BACKLOG (Phase 6 security hardening).
 */

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/auth/supabase-server";
import { captureException } from "@/lib/observability/capture";

const passwordSchema = z.object({
  password: z
    .string()
    .min(8, "Use at least 8 characters")
    .max(200, "That password is implausibly long"),
});

export type ChangePasswordResult =
  | { ok: true }
  | { ok: false; reason: "invalid" | "auth_error"; message: string };

export async function changePassword(input: unknown): Promise<ChangePasswordResult> {
  const parsed = passwordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid",
      message: parsed.error.issues[0]?.message ?? "Pick a stronger password.",
    };
  }
  await requireUser("/account/security");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    captureException(error, {
      tags: { area: "account", action: "changePassword" },
    });
    return {
      ok: false,
      reason: "auth_error",
      message:
        error.message ||
        "Couldn't update your password right now. Try again, or sign out and back in.",
    };
  }
  return { ok: true };
}

export async function signOutEverywhere(): Promise<void> {
  await requireUser("/account/security");
  const supabase = await createSupabaseServerClient();
  // 'global' scope kills every refresh token Supabase has issued to this
  // user, so other tabs / devices are signed out on their next request.
  await supabase.auth.signOut({ scope: "global" });
  redirect("/");
}
