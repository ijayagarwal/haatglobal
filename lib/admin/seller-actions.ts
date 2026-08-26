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

const optionalNote = z
  .string()
  .max(500)
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

const approveSchema = z.object({
  sellerId: z.string().uuid(),
  /** Internal — admin eyes only. */
  note: optionalNote,
  /** Shown to the seller on their dashboard. */
  sellerNote: optionalNote,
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
    sellerNote: formData.get("sellerNote") ?? undefined,
  });
  if (!parsed.success) redirect("/admin/sellers");
  const { sellerId, note, sellerNote } = parsed.data;

  try {
    await db
      .update(sellers)
      .set({
        adminApprovedAt: new Date(),
        adminReviewNote: note ?? null,
        // Only stamp the seller-facing note when there is one. Writing null
        // here on every approval would wipe a message left during an earlier
        // hold that the seller has not read yet.
        ...(sellerNote
          ? { reviewNoteForSeller: sellerNote, reviewNoteForSellerAt: new Date() }
          : {}),
      })
      .where(eq(sellers.id, sellerId));
    await recordSellerEvent({
      actorId: admin.id,
      sellerId,
      action: "seller.admin_approved",
      payload: { note: note ?? null, sellerNote: sellerNote ?? null },
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "approve-seller", sellerId });
  }

  log.info({ actorId: admin.id, sellerId }, "seller approved by admin");
  revalidatePath(`/admin/sellers/${sellerId}`);
  revalidatePath("/admin/sellers");
  redirect(`/admin/sellers/${sellerId}`);
}

const sellerNoteSchema = z.object({
  sellerId: z.string().uuid(),
  sellerNote: z
    .string()
    .trim()
    .min(8, "Write a sentence the seller can act on.")
    .max(500)
    .transform((v) => v.trim()),
});

/**
 * Send the seller a message without changing their approval state.
 *
 * This is the gap that made review unworkable: an admin could tell that
 * something was wrong with an application — a cut-off PAN scan, a GST
 * certificate in the wrong name — write it down, and have no way to get it in
 * front of the person who could fix it. The note sat on the admin detail page
 * while the seller saw only "your shop is under review" and waited.
 *
 * Deliberately does NOT touch adminApprovedAt: asking a question is not a
 * decision, and a seller mid-correction should stay exactly where they are.
 */
export async function sendSellerReviewNote(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = sellerNoteSchema.safeParse({
    sellerId: formData.get("sellerId"),
    sellerNote: formData.get("sellerNote") ?? "",
  });
  if (!parsed.success) redirect("/admin/sellers");
  const { sellerId, sellerNote } = parsed.data;

  try {
    await db
      .update(sellers)
      .set({ reviewNoteForSeller: sellerNote, reviewNoteForSellerAt: new Date() })
      .where(eq(sellers.id, sellerId));
    await recordSellerEvent({
      actorId: admin.id,
      sellerId,
      action: "seller.review_note_sent",
      payload: { sellerNote },
    });
  } catch (err) {
    captureException(err, { area: "admin", action: "send-seller-review-note", sellerId });
  }

  log.info({ actorId: admin.id, sellerId }, "review note sent to seller");
  revalidatePath(`/admin/sellers/${sellerId}`);
  revalidatePath("/seller");
  redirect(`/admin/sellers/${sellerId}`);
}

/**
 * Clear the seller-facing note once the seller has fixed the thing it asked
 * about, so a resolved request stops shouting from their dashboard.
 */
export async function clearSellerReviewNote(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const sellerId = z.string().uuid().safeParse(formData.get("sellerId"));
  if (!sellerId.success) redirect("/admin/sellers");

  try {
    await db
      .update(sellers)
      .set({ reviewNoteForSeller: null, reviewNoteForSellerAt: null })
      .where(eq(sellers.id, sellerId.data));
    await recordSellerEvent({
      actorId: admin.id,
      sellerId: sellerId.data,
      action: "seller.review_note_cleared",
      payload: {},
    });
  } catch (err) {
    captureException(err, {
      area: "admin",
      action: "clear-seller-review-note",
      sellerId: sellerId.data,
    });
  }

  revalidatePath(`/admin/sellers/${sellerId.data}`);
  revalidatePath("/seller");
  redirect(`/admin/sellers/${sellerId.data}`);
}

const holdSchema = z.object({
  sellerId: z.string().uuid(),
  /**
   * The hold reason was always written to be seller-readable (the validation
   * message said so), it just never reached them. It now populates the
   * seller-facing column as well as the internal one — a seller whose shop is
   * put back on hold has to be told why, or the block is unactionable.
   */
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
      .set({
        adminApprovedAt: null,
        adminReviewNote: reason,
        reviewNoteForSeller: reason,
        reviewNoteForSellerAt: new Date(),
      })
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
