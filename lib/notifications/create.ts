import "server-only";

/**
 * createNotification — Plan P5.C086.
 *
 * One-line API the caller sites use:
 *   await createNotification({ userId, kind, title, body, href, payload });
 *
 * Idempotency: dedupe by (userId, kind, payload.dedupeKey) when
 * the caller provides a dedupeKey in payload — the matcher's
 * rfq_invite fan-out, for instance, uses (rfqId) to avoid
 * double-notifying on a retry.
 *
 * Fire-and-forget at the call site: failures are logged but never
 * surface to the user's flow.
 */

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { type NotificationKind, notifications } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

export type CreateNotificationInput = {
  userId: string;
  kind: NotificationKind;
  title: string;
  body?: string | null;
  href: string;
  payload?: Record<string, string | number | boolean>;
  /** When provided, used as a dedupe guard: a prior unread
   *  notification with the same (userId, kind, dedupeKey) wins. */
  dedupeKey?: string;
};

export async function createNotification(input: CreateNotificationInput): Promise<void> {
  try {
    if (input.dedupeKey) {
      const [existing] = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, input.userId),
            eq(notifications.kind, input.kind),
            sql`${notifications.payload}->>'dedupeKey' = ${input.dedupeKey}`,
            sql`${notifications.readAt} IS NULL`,
          ),
        )
        .limit(1);
      if (existing) {
        return;
      }
    }

    await db.insert(notifications).values({
      userId: input.userId,
      kind: input.kind,
      title: input.title,
      body: input.body ?? null,
      href: input.href,
      payload: input.dedupeKey
        ? { ...(input.payload ?? {}), dedupeKey: input.dedupeKey }
        : (input.payload ?? null),
    });
    log.info({ userId: input.userId, kind: input.kind }, "notification created");
  } catch (err) {
    captureException(err, { area: "notifications", action: "create", kind: input.kind });
  }
}
