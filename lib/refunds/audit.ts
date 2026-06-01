import "server-only";

/**
 * Audit-log helper for refund-domain events — Plan P4.C064.
 *
 * Every privileged decision (seller contest, admin approve / deny /
 * split, refund settlement) gets a row so the dispute lifecycle is
 * fully reconstructible from audit_logs. action names follow
 * `refund.<verb>`.
 */

import { db } from "@/lib/db/client";
import { auditLogs } from "@/lib/db/schema";

export type RefundAuditEvent = {
  actorId: string | null;
  refundRequestId: string;
  action:
    | "refund.submit"
    | "refund.auto_dispatch"
    | "refund.contest"
    | "refund.admin_approve"
    | "refund.admin_deny"
    | "refund.admin_split";
  payload?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
};

export async function recordRefundEvent(event: RefundAuditEvent): Promise<void> {
  await db.insert(auditLogs).values({
    actorId: event.actorId,
    action: event.action,
    targetType: "refund_request",
    targetId: event.refundRequestId,
    ip: event.ip ?? null,
    userAgent: event.userAgent ?? null,
    payload: event.payload ?? null,
  });
}
