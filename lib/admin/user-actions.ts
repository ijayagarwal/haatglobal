"use server";

/**
 * Admin user actions — Plan P6.C004.
 *
 * softDeleteUser — flips users.deletedAt + audit-logs the reason
 *                  (typically a buyer GDPR delete request). The
 *                  hard-delete cron sweeps rows older than 90 days.
 * restoreUser    — clears deletedAt if the request was revoked
 *                  inside the window.
 *
 * Hard-delete (DROP the row + cascade) lives in a separate cron
 * route — see lib/admin/user-hard-delete-cron.ts.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { auditLogs, users } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

const softDeleteSchema = z.object({
  userId: z.string().uuid(),
  reason: z
    .string()
    .min(8, "Reason is too short — what's driving the delete?")
    .max(500)
    .transform((v) => v.trim()),
});

export async function softDeleteUser(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = softDeleteSchema.safeParse({
    userId: formData.get("userId"),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) redirect("/admin/users");
  const input = parsed.data;

  // Self-deletion guard — admins can't delete themselves
  // accidentally.
  if (input.userId === admin.id) {
    redirect("/admin/users");
  }

  const [existing] = await db
    .select({ id: users.id, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);
  if (!existing) redirect("/admin/users");
  if (existing.deletedAt) redirect(`/admin/users/${existing.id}`);

  try {
    await db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, existing.id));
    await db.insert(auditLogs).values({
      actorId: admin.id,
      action: "user.soft_deleted",
      targetType: "user",
      targetId: existing.id,
      payload: { reason: input.reason },
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "soft-delete-user", userId: existing.id });
  }

  log.warn(
    { actorId: admin.id, userId: existing.id, reason: input.reason },
    "user soft-deleted by admin",
  );
  revalidatePath(`/admin/users/${existing.id}`);
  revalidatePath("/admin/users");
  redirect(`/admin/users/${existing.id}`);
}

export async function restoreUser(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  if (!userId) redirect("/admin/users");

  try {
    await db.update(users).set({ deletedAt: null }).where(eq(users.id, userId));
    await db.insert(auditLogs).values({
      actorId: admin.id,
      action: "user.restored",
      targetType: "user",
      targetId: userId,
      payload: {},
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "restore-user", userId });
  }

  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/users");
  redirect(`/admin/users/${userId}`);
}
