/**
 * Pack-reminder + escalation logic — Plan P4.C044.
 *
 * Two scheduled passes work on the same `shipments` table:
 *
 *   • runPackReminders()    — finds shipments still in pending_pack
 *                             after 48h of the parent order being
 *                             placed, sends the seller a nudge email,
 *                             stamps pack_reminder_sent_at.
 *
 *   • runPackEscalations()  — finds shipments still in pending_pack
 *                             after 72h, logs a structured support-
 *                             handoff event + stamps pack_escalated_at.
 *                             Real support routing (Linear/Zendesk
 *                             ticket) lands in Phase 5 — this is the
 *                             durable trail until then.
 *
 * Both are idempotent: the timestamps act as natural latches.
 *
 * Hour thresholds are constants (not env-tunable) for now — the spec
 * §10 S-04 spells them out and changing them is a deliberate decision,
 * not a knob to flip.
 */

import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { orders, sellers, shipments, users } from "@/lib/db/schema";
import { sendSellerPackReminderEmail } from "@/lib/email/senders";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

const REMINDER_HOURS = 48;
const ESCALATION_HOURS = 72;

export type PackReminderResult = {
  sent: number;
  examined: number;
};

export type PackEscalationResult = {
  escalated: number;
  examined: number;
};

export async function runPackReminders(now: Date = new Date()): Promise<PackReminderResult> {
  const cutoff = new Date(now.getTime() - REMINDER_HOURS * 60 * 60 * 1000);

  const candidates = await db
    .select({
      shipmentId: shipments.id,
      orderNumber: orders.orderNumber,
      placedAt: orders.placedAt,
      sellerUserId: sellers.userId,
    })
    .from(shipments)
    .innerJoin(orders, eq(shipments.orderId, orders.id))
    .innerJoin(sellers, eq(shipments.sellerId, sellers.id))
    .where(
      and(
        eq(shipments.status, "pending_pack"),
        isNull(shipments.packReminderSentAt),
        lt(orders.placedAt, cutoff),
      ),
    );

  if (candidates.length === 0) return { sent: 0, examined: 0 };

  let sent = 0;
  for (const c of candidates) {
    const [user] = await db
      .select({ email: users.email, name: users.name })
      .from(users)
      .where(eq(users.id, c.sellerUserId))
      .limit(1);
    if (!user?.email) {
      log.warn(
        { shipmentId: c.shipmentId, sellerUserId: c.sellerUserId },
        "pack-reminder: seller has no email on file",
      );
      continue;
    }

    const hoursOpen = Math.floor((now.getTime() - c.placedAt.getTime()) / (60 * 60 * 1000));
    try {
      await sendSellerPackReminderEmail({
        to: user.email,
        sellerFirstName: user.name?.split(" ")[0] ?? null,
        orderNumber: c.orderNumber,
        shipmentId: c.shipmentId,
        hoursOpen,
      });
    } catch (err) {
      captureException(err, {
        tags: { area: "cron", job: "pack-reminders" },
        extra: { shipmentId: c.shipmentId },
      });
      continue;
    }

    await db
      .update(shipments)
      .set({ packReminderSentAt: now })
      .where(eq(shipments.id, c.shipmentId));
    sent += 1;
  }

  return { sent, examined: candidates.length };
}

export async function runPackEscalations(now: Date = new Date()): Promise<PackEscalationResult> {
  const cutoff = new Date(now.getTime() - ESCALATION_HOURS * 60 * 60 * 1000);

  const candidates = await db
    .select({
      shipmentId: shipments.id,
      orderNumber: orders.orderNumber,
      sellerId: shipments.sellerId,
      placedAt: orders.placedAt,
    })
    .from(shipments)
    .innerJoin(orders, eq(shipments.orderId, orders.id))
    .where(
      and(
        eq(shipments.status, "pending_pack"),
        isNull(shipments.packEscalatedAt),
        lt(orders.placedAt, cutoff),
      ),
    );

  if (candidates.length === 0) return { escalated: 0, examined: 0 };

  for (const c of candidates) {
    const hoursOpen = Math.floor((now.getTime() - c.placedAt.getTime()) / (60 * 60 * 1000));
    log.warn(
      {
        shipmentId: c.shipmentId,
        orderNumber: c.orderNumber,
        sellerId: c.sellerId,
        hoursOpen,
      },
      "pack-escalation: support handoff (mock — real ticket creation lands Phase 5)",
    );
  }

  await db
    .update(shipments)
    .set({ packEscalatedAt: now })
    .where(
      inArray(
        shipments.id,
        candidates.map((c) => c.shipmentId),
      ),
    );

  return { escalated: candidates.length, examined: candidates.length };
}
