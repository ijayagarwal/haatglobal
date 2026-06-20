"use server";

/**
 * Admin seller actions — Plan P6.C003.
 *
 * overrideSellerTier — pin tier to admin choice; clears any pending
 *                      demotion warning + records a reason. The
 *                      automatic evaluator skips overridden sellers.
 * clearTierOverride  — release the lock; evaluator resumes.
 * suspendSeller      — flips suspendedAt + reason. Suspended sellers
 *                      can't accept new orders + listings hide.
 * unsuspendSeller    — clear the flag.
 *
 * Every action audit-logs via recordSellerEvent (actor, seller_id,
 * action name, payload reason). IDOR-safe: requireAdmin enforces
 * type=admin at the action layer in addition to the layout gate.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers, sellerTierEnum } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { recordSellerEvent } from "@/lib/seller/audit";

const overrideSchema = z.object({
  sellerId: z.string().uuid(),
  tier: z.enum(sellerTierEnum.enumValues),
  reason: z
    .string()
    .min(8, "Reason is too short — write a sentence the seller could read.")
    .max(500)
    .transform((v) => v.trim()),
});

export async function overrideSellerTier(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = overrideSchema.safeParse({
    sellerId: formData.get("sellerId"),
    tier: formData.get("tier"),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) {
    redirect("/admin/sellers");
  }
  const input = parsed.data;

  const [existing] = await db
    .select({ id: sellers.id, prevTier: sellers.tier })
    .from(sellers)
    .where(eq(sellers.id, input.sellerId))
    .limit(1);
  if (!existing) redirect("/admin/sellers");

  try {
    await db
      .update(sellers)
      .set({
        tier: input.tier,
        tierOverrideReason: input.reason,
        tierOverrideAt: new Date(),
        tierDemotionWarnedAt: null,
        tierDemotionWarnedTo: null,
      })
      .where(eq(sellers.id, existing.id));

    await recordSellerEvent({
      actorId: admin.id,
      sellerId: existing.id,
      action: "seller.admin_tier_override",
      payload: {
        from: existing.prevTier,
        to: input.tier,
        reason: input.reason,
      },
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "tier-override", sellerId: existing.id });
  }

  log.info(
    { actorId: admin.id, sellerId: existing.id, to: input.tier },
    "seller tier override applied",
  );
  revalidatePath(`/admin/sellers/${existing.id}`);
  revalidatePath("/admin/sellers");
  redirect(`/admin/sellers/${existing.id}`);
}

export async function clearTierOverride(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const sellerId = String(formData.get("sellerId") ?? "");
  if (!sellerId) redirect("/admin/sellers");

  try {
    await db
      .update(sellers)
      .set({ tierOverrideAt: null, tierOverrideReason: null })
      .where(eq(sellers.id, sellerId));
    await recordSellerEvent({
      actorId: admin.id,
      sellerId,
      action: "seller.admin_tier_override_cleared",
      payload: {},
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "tier-override-clear", sellerId });
  }

  revalidatePath(`/admin/sellers/${sellerId}`);
  revalidatePath("/admin/sellers");
  redirect(`/admin/sellers/${sellerId}`);
}

const suspendSchema = z.object({
  sellerId: z.string().uuid(),
  reason: z
    .string()
    .min(8, "Reason is too short — write a sentence the seller could read.")
    .max(500)
    .transform((v) => v.trim()),
});

export async function suspendSeller(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = suspendSchema.safeParse({
    sellerId: formData.get("sellerId"),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) {
    redirect("/admin/sellers");
  }
  const input = parsed.data;

  try {
    await db
      .update(sellers)
      .set({ suspendedAt: new Date(), suspendedReason: input.reason })
      .where(eq(sellers.id, input.sellerId));

    await recordSellerEvent({
      actorId: admin.id,
      sellerId: input.sellerId,
      action: "seller.suspended",
      payload: { reason: input.reason },
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "suspend-seller", sellerId: input.sellerId });
  }

  log.warn({ actorId: admin.id, sellerId: input.sellerId }, "seller suspended by admin");
  revalidatePath(`/admin/sellers/${input.sellerId}`);
  revalidatePath("/admin/sellers");
  redirect(`/admin/sellers/${input.sellerId}`);
}

export async function unsuspendSeller(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const sellerId = String(formData.get("sellerId") ?? "");
  if (!sellerId) redirect("/admin/sellers");

  try {
    await db
      .update(sellers)
      .set({ suspendedAt: null, suspendedReason: null })
      .where(eq(sellers.id, sellerId));
    await recordSellerEvent({
      actorId: admin.id,
      sellerId,
      action: "seller.unsuspended",
      payload: {},
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "unsuspend-seller", sellerId });
  }

  revalidatePath(`/admin/sellers/${sellerId}`);
  revalidatePath("/admin/sellers");
  redirect(`/admin/sellers/${sellerId}`);
}

const approveSchema = z.object({
  sellerId: z.string().uuid(),
  note: z
    .string()
    .max(500)
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined)),
});

/**
 * Approve a seller — lifts the verification gate so their listings can be
 * published. Records an optional note + audit-logs.
 */
export async function approveSeller(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = approveSchema.safeParse({
    sellerId: formData.get("sellerId"),
    note: formData.get("note") ?? undefined,
  });
  if (!parsed.success) redirect("/admin/sellers");
  const { sellerId, note } = parsed.data;

  try {
    await db
      .update(sellers)
      .set({ adminApprovedAt: new Date(), adminReviewNote: note ?? null })
      .where(eq(sellers.id, sellerId));
    await recordSellerEvent({
      actorId: admin.id,
      sellerId,
      action: "seller.admin_approved",
      payload: { note: note ?? null },
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "approve-seller", sellerId });
  }

  log.info({ actorId: admin.id, sellerId }, "seller approved by admin");
  revalidatePath(`/admin/sellers/${sellerId}`);
  revalidatePath("/admin/sellers");
  redirect(`/admin/sellers/${sellerId}`);
}

const holdSchema = z.object({
  sellerId: z.string().uuid(),
  reason: z
    .string()
    .min(8, "Reason is too short — write a sentence the seller could read.")
    .max(500)
    .transform((v) => v.trim()),
});

/**
 * Put an approved seller back into review (e.g. a problem surfaced). Clears
 * adminApprovedAt so publishing is blocked again; records the reason.
 */
export async function revokeSellerApproval(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = holdSchema.safeParse({
    sellerId: formData.get("sellerId"),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) redirect("/admin/sellers");
  const { sellerId, reason } = parsed.data;

  try {
    await db
      .update(sellers)
      .set({ adminApprovedAt: null, adminReviewNote: reason })
      .where(eq(sellers.id, sellerId));
    await recordSellerEvent({
      actorId: admin.id,
      sellerId,
      action: "seller.admin_approval_revoked",
      payload: { reason },
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "revoke-seller-approval", sellerId });
  }

  log.warn({ actorId: admin.id, sellerId }, "seller approval revoked by admin");
  revalidatePath(`/admin/sellers/${sellerId}`);
  revalidatePath("/admin/sellers");
  redirect(`/admin/sellers/${sellerId}`);
}
