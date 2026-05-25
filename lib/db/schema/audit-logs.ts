/**
 * audit_logs — tamper-evident record of privileged actions.
 *
 * Developer Build Spec §16.1 + §16.3:
 *   "Field-rep onboarding: every rep action audit-logged with rep identity,
 *    IP, and seller id."  "Audit logs of all admin actions retained 1 year."
 *
 * Append-only by convention (no updates/deletes from app code). actor_id is
 * the user performing the action; target_type/target_id identify what was
 * acted upon. payload holds a structured before/after or context blob.
 */

import { index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { users } from "./users";

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: primaryId(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(), // e.g. "seller.onboard", "refund.approve"
    targetType: text("target_type"), // e.g. "seller", "order", "listing"
    targetId: uuid("target_id"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    payload: jsonb("payload"),
    ...timestamps,
  },
  (t) => [
    index("audit_logs_actor_idx").on(t.actorId),
    index("audit_logs_action_idx").on(t.action),
    index("audit_logs_target_idx").on(t.targetType, t.targetId),
  ],
);

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
