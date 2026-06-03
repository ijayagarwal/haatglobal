import "server-only";

/**
 * Notification read queries — Plan P5.C087.
 *
 * Two callers: the bell dropdown (last 10 + unread count) and the
 * full /seller/notifications list page.
 */

import { count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { type Notification, notifications } from "@/lib/db/schema";

export const NOTIFICATION_DROPDOWN_LIMIT = 10;

export async function loadRecentNotifications(
  userId: string,
  limit: number = NOTIFICATION_DROPDOWN_LIMIT,
): Promise<Notification[]> {
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function countUnreadNotifications(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .where(sql`${notifications.userId} = ${userId} AND ${notifications.readAt} IS NULL`);
  return Number(row?.n ?? 0);
}
