"use server";

/**
 * Admin RFQ actions — Plan P6.C008.
 *
 * flagRfq   — flips flaggedAt + flaggedReason + flaggedByUserId.
 *             Hides the RFQ from the buyer's outgoing list + the
 *             matcher silently drops any new invite cycles.
 * unflagRfq — clears the flag; behaviour returns to normal.
 *
 * Sellers who already received the invite still see the original
 * RFQ — no retroactive censoring.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { auditLogs, rfqs } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

const flagSchema = z.object({
  rfqId: z.string().uuid(),
  reason: z
    .string()
    .min(8, "Reason is too short — write a sentence the buyer could read.")
    .max(500)
    .transform((v) => v.trim()),
});

export async function flagRfq(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = flagSchema.safeParse({
    rfqId: formData.get("rfqId"),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) redirect("/admin/rfqs");
  const input = parsed.data;

  try {
    await db
      .update(rfqs)
      .set({
        flaggedAt: new Date(),
        flaggedReason: input.reason,
        flaggedByUserId: admin.id,
      })
      .where(eq(rfqs.id, input.rfqId));
    await db.insert(auditLogs).values({
      actorId: admin.id,
      action: "rfq.admin_flagged",
      targetType: "rfq",
      targetId: input.rfqId,
      payload: { reason: input.reason },
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "flag-rfq", rfqId: input.rfqId });
  }

  log.warn({ actorId: admin.id, rfqId: input.rfqId }, "rfq flagged by admin");
  revalidatePath(`/admin/rfqs/${input.rfqId}`);
  revalidatePath("/admin/rfqs");
  redirect(`/admin/rfqs/${input.rfqId}`);
}

export async function unflagRfq(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const rfqId = String(formData.get("rfqId") ?? "");
  if (!rfqId) redirect("/admin/rfqs");

  try {
    await db
      .update(rfqs)
      .set({ flaggedAt: null, flaggedReason: null, flaggedByUserId: null })
      .where(eq(rfqs.id, rfqId));
    await db.insert(auditLogs).values({
      actorId: admin.id,
      action: "rfq.admin_unflagged",
      targetType: "rfq",
      targetId: rfqId,
      payload: {},
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "unflag-rfq", rfqId });
  }

  revalidatePath(`/admin/rfqs/${rfqId}`);
  revalidatePath("/admin/rfqs");
  redirect(`/admin/rfqs/${rfqId}`);
}
