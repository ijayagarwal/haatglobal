import "server-only";

/**
 * Audit-log helpers for seller-domain events.
 *
 * Action names follow `seller.<verb>` so cross-domain queries stay readable
 * (cf. `refund.approve`, `admin.suspend` etc. landing later). actorId is
 * the user performing the action (here, the seller themselves for
 * self-onboarding; field-rep flows in P2.C036-040 pass the rep id and the
 * seller as the target).
 */

import { db } from "@/lib/db/client";
import { auditLogs } from "@/lib/db/schema";

export type SellerAuditEvent = {
  actorId: string;
  sellerId: string;
  action: `seller.${string}`;
  payload?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
};

export async function recordSellerEvent(event: SellerAuditEvent): Promise<void> {
  await db.insert(auditLogs).values({
    actorId: event.actorId,
    action: event.action,
    targetType: "seller",
    targetId: event.sellerId,
    ip: event.ip ?? null,
    userAgent: event.userAgent ?? null,
    payload: event.payload ?? null,
  });
}

export type ProductAuditEvent = {
  actorId: string;
  productId: string;
  action: `product.${string}`;
  payload?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
};

export async function recordProductEvent(event: ProductAuditEvent): Promise<void> {
  await db.insert(auditLogs).values({
    actorId: event.actorId,
    action: event.action,
    targetType: "product",
    targetId: event.productId,
    ip: event.ip ?? null,
    userAgent: event.userAgent ?? null,
    payload: event.payload ?? null,
  });
}
