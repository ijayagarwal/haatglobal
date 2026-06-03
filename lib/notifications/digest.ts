import "server-only";

/**
 * Notification digest sweep — Plan P5.C089.
 *
 * Hourly cron. Walks every notification still unread + un-emailed
 * after 24h, groups by recipient, sends one digest email per
 * user, marks the included rows as emailedAt=now.
 *
 * Idempotency:
 *   • emailedAt persisted so the next sweep skips the same rows
 *   • sender's (template, runId, recipient) key dedupes at Resend
 *
 * Failure mode: a per-recipient send failure leaves emailedAt
 * unset so the next sweep retries. We don't auto-mark all-emailed
 * just because one batch failed.
 */

import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { notifications, users } from "@/lib/db/schema";
import { sendNotificationDigestEmail } from "@/lib/email/senders";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { digestCutoff } from "./digest-pure";

export type DigestSweepResult = {
  scanned: number;
  recipients: number;
  sent: number;
  errors: number;
};

export async function runNotificationDigestSweep(
  now: Date = new Date(),
): Promise<DigestSweepResult> {
  const cutoff = digestCutoff(now);
  const runId = isoStamp(now);

  const rows = await db
    .select({
      id: notifications.id,
      userId: notifications.userId,
      title: notifications.title,
      body: notifications.body,
      href: notifications.href,
      email: users.email,
      name: users.name,
    })
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .where(
      and(
        isNull(notifications.readAt),
        isNull(notifications.emailedAt),
        lte(notifications.createdAt, cutoff),
      ),
    );

  const result: DigestSweepResult = {
    scanned: rows.length,
    recipients: 0,
    sent: 0,
    errors: 0,
  };
  if (rows.length === 0) {
    log.info({ runId }, "notification digest sweep — nothing to do");
    return result;
  }

  // Group by user.
  const byUser = new Map<
    string,
    {
      email: string;
      name: string | null;
      items: typeof rows;
    }
  >();
  for (const row of rows) {
    if (!row.email) continue;
    const cur = byUser.get(row.userId);
    if (cur) {
      cur.items.push(row);
    } else {
      byUser.set(row.userId, { email: row.email, name: row.name, items: [row] });
    }
  }
  result.recipients = byUser.size;

  const feedUrlFor = (kindHint: string): string => {
    const base = env.NEXT_PUBLIC_APP_URL;
    // Pick the right list page based on the first item's href —
    // seller paths start with /seller, B2B with /b2b, buyer with
    // /account or /orders.
    if (kindHint.startsWith("/seller")) return `${base}/seller/notifications`;
    if (kindHint.startsWith("/b2b") || kindHint.startsWith("/business"))
      return `${base}/account/notifications`;
    return `${base}/account/notifications`;
  };

  for (const [userId, bundle] of byUser) {
    try {
      await sendNotificationDigestEmail({
        to: bundle.email,
        recipientFirstName: firstNameOf(bundle.name),
        items: bundle.items.map((i) => ({
          title: i.title,
          body: i.body,
          href: `${env.NEXT_PUBLIC_APP_URL}${i.href}`,
        })),
        feedUrl: feedUrlFor(bundle.items[0]?.href ?? "/"),
        runId,
      });

      await db
        .update(notifications)
        .set({ emailedAt: now })
        .where(
          inArray(
            notifications.id,
            bundle.items.map((i) => i.id),
          ),
        );

      result.sent += 1;
    } catch (err) {
      result.errors += 1;
      captureException(err, {
        area: "notifications",
        action: "digest-send",
        userId,
      });
    }
  }

  log.info({ runId, ...result }, "notification digest sweep complete");
  return result;
}

function firstNameOf(full: string | null): string | null {
  if (!full) return null;
  const [first] = full.trim().split(/\s+/);
  return first ?? null;
}

function isoStamp(d: Date): string {
  return d.toISOString().slice(0, 13).replace(/[-T:]/g, ""); // YYYYMMDDHH
}
