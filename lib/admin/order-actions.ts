"use server";

/**
 * Admin order actions — Plan P6.C007.
 *
 * cancelOrder            — sets status='cancelled' + audit-logs.
 *                          Doesn't refund automatically; use
 *                          /admin/refunds for the money side.
 * forceUpdateOrderStatus — admin override for stuck orders the
 *                          carrier webhooks missed. Limited to
 *                          forward-only transitions to keep
 *                          accounting clean.
 *
 * Every action is gated by requireAdmin + audit-logged to
 * auditLogs with the actor + reason.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { reverseEarnings } from "@/lib/ambassadors/lifecycle";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { auditLogs, orders } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { restoreOrderStock } from "@/lib/orders/stock";

const ALLOWED_FORCE_STATUSES = ["paid", "processing", "shipped", "delivered"] as const;

const cancelSchema = z.object({
  orderNumber: z.string().min(1).max(40),
  reason: z
    .string()
    .min(8, "Reason is too short — write a sentence the seller could read.")
    .max(500)
    .transform((v) => v.trim()),
});

export async function cancelOrder(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = cancelSchema.safeParse({
    orderNumber: formData.get("orderNumber"),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) redirect("/admin/orders");
  const input = parsed.data;

  const [existing] = await db
    .select({ id: orders.id, status: orders.status })
    .from(orders)
    .where(eq(orders.orderNumber, input.orderNumber))
    .limit(1);
  if (!existing) redirect("/admin/orders");
  if (existing.status === "delivered" || existing.status === "refunded") {
    redirect(`/admin/orders/${input.orderNumber}`);
  }
  // Already cancelled → no-op so stock can't be restored a second time.
  if (existing.status === "cancelled") {
    redirect(`/admin/orders/${input.orderNumber}`);
  }

  try {
    // Status flip + stock restore in one transaction: a cancelled order is
    // voided before fulfilment, so its reserved units return to the shelf.
    // (Refunds are separate — keep-it/partial leave the goods with the buyer
    // and returns restock only when the item physically comes back.)
    await db.transaction(async (tx) => {
      await tx.update(orders).set({ status: "cancelled" }).where(eq(orders.id, existing.id));
      await restoreOrderStock(existing.id, tx);
      await tx.insert(auditLogs).values({
        actorId: admin.id,
        action: "order.admin_cancelled",
        targetType: "order",
        targetId: existing.id,
        payload: { reason: input.reason, prevStatus: existing.status, stockRestored: true },
      });
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "cancel-order", orderId: existing.id });
  }
  // A cancelled order earns nobody a commission.
  await reverseEarnings({ orderId: existing.id, reason: `order cancelled: ${input.reason}` });

  log.warn({ actorId: admin.id, orderId: existing.id }, "order cancelled by admin");
  revalidatePath(`/admin/orders/${input.orderNumber}`);
  revalidatePath("/admin/orders");
  redirect(`/admin/orders/${input.orderNumber}`);
}

const forceStatusSchema = z.object({
  orderNumber: z.string().min(1).max(40),
  status: z.enum(ALLOWED_FORCE_STATUSES),
  reason: z
    .string()
    .min(8, "Reason is too short — explain why the carrier path missed this.")
    .max(500)
    .transform((v) => v.trim()),
});

export async function forceUpdateOrderStatus(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = forceStatusSchema.safeParse({
    orderNumber: formData.get("orderNumber"),
    status: formData.get("status"),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) redirect("/admin/orders");
  const input = parsed.data;

  const [existing] = await db
    .select({ id: orders.id, status: orders.status })
    .from(orders)
    .where(eq(orders.orderNumber, input.orderNumber))
    .limit(1);
  if (!existing) redirect("/admin/orders");

  try {
    await db.update(orders).set({ status: input.status }).where(eq(orders.id, existing.id));
    await db.insert(auditLogs).values({
      actorId: admin.id,
      action: "order.admin_force_status",
      targetType: "order",
      targetId: existing.id,
      payload: {
        reason: input.reason,
        prevStatus: existing.status,
        nextStatus: input.status,
      },
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "force-order-status", orderId: existing.id });
  }

  log.warn(
    { actorId: admin.id, orderId: existing.id, to: input.status },
    "order status force-updated by admin",
  );
  revalidatePath(`/admin/orders/${input.orderNumber}`);
  revalidatePath("/admin/orders");
  redirect(`/admin/orders/${input.orderNumber}`);
}
