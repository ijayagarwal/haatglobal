"use server";

/**
 * Notification actions — Plan P5.C088.
 *
 * markAllNotificationsRead — flips readAt for every unread row
 *                             owned by the current user.
 * markNotificationRead     — flips a single row + redirects to
 *                             its href (the dropdown's
 *                             click-through path).
 */

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { notifications } from "@/lib/db/schema";
import { captureException } from "@/lib/observability/capture";

export async function markAllNotificationsRead(_form: FormData): Promise<void> {
  const profile = await requireUser("/");
  try {
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, profile.id), isNull(notifications.readAt)));
  } catch (err) {
    captureException(err, { area: "notifications", action: "mark-all-read" });
  }
  revalidatePath("/seller/notifications");
  revalidatePath("/account/notifications");
}

const clickSchema = z.object({
  id: z.string().uuid(),
});

export async function markNotificationReadAndGo(formData: FormData): Promise<never> {
  const profile = await requireUser("/");
  const parsed = clickSchema.safeParse({ id: formData.get("id") });
  if (!parsed.success) {
    redirect("/");
  }

  let href = "/";
  try {
    const [row] = await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, parsed.data.id), eq(notifications.userId, profile.id)))
      .returning({ href: notifications.href });
    if (row?.href) href = row.href;
  } catch (err) {
    captureException(err, { area: "notifications", action: "mark-one-and-go" });
  }
  redirect(href);
}
