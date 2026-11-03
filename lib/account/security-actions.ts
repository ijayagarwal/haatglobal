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
 * AUTH_PROVIDER=haat (ADR-014) does the same through Better Auth: the new
 * password is set for the signed-in user (a credential account is created
 * if they only ever used Google or a magic link) and their other sessions
 * are revoked, and sign-out-everywhere deletes every session row. Both read
 * the session from the database, not the 5-minute cookie cache, so a
 * session that was already revoked cannot use them.
 *
 * Listing active sessions per device is not exposed yet — Supabase's
 * `auth.admin.listSessionsByUser` requires the service-role key on the
 * server, and a dedicated UI for it is heavier than fits this stretch.
 * Tracked in BACKLOG (Phase 6 security hardening).
 */

import { redirect } from "next/navigation";
import { z } from "zod";
import { haatSetPassword, haatSignOutEverywhere } from "@/lib/auth/haat";
import { MAX_PASSWORD_LENGTH } from "@/lib/auth/limits";
import { requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/auth/supabase-server";
import { env } from "@/lib/env";
import { captureException } from "@/lib/observability/capture";

const passwordSchema = z.object({
  password: z
    .string()
    .min(8, "Use at least 8 characters")
    // Better Auth refuses longer passwords at sign-in, so never set one.
    .max(MAX_PASSWORD_LENGTH, "That password is implausibly long"),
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
  const profile = await requireUser("/account/security");
  if (env.AUTH_PROVIDER === "haat") {
    try {
      const changed = await haatSetPassword(profile.id, parsed.data.password);
      if (!changed) {
        return {
          ok: false,
          reason: "auth_error",
          message: "Your session has ended. Sign in again, then change your password.",
        };
      }
      return { ok: true };
    } catch (error) {
      captureException(error, {
        tags: { area: "account", action: "changePassword" },
      });
      return {
        ok: false,
        reason: "auth_error",
        message: "Couldn't update your password right now. Try again, or sign out and back in.",
      };
    }
  }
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
  if (env.AUTH_PROVIDER === "haat") {
    const revoked = await haatSignOutEverywhere();
    // Not revoked: this browser's session had already ended, so nothing
    // was signed out. Sign in again and repeat it.
    redirect(revoked ? "/" : `/login?next=${encodeURIComponent("/account/security")}`);
  }
  const supabase = await createSupabaseServerClient();
  // 'global' scope kills every refresh token Supabase has issued to this
  // user, so other tabs / devices are signed out on their next request.
  await supabase.auth.signOut({ scope: "global" });
  redirect("/");
}
