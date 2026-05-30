"use server";

/**
 * Admin actions for the listing-review queue (P2.C094).
 *
 *   approveProductReview  — clears the flag, drops the listing back to draft
 *                           so the seller can publish on their own schedule.
 *                           Approval = "the content is OK" but the publish
 *                           call still belongs to the seller.
 *   rejectProductReview   — archives the listing with a typed reason in
 *                           flagged_reasons, surfaced back to the seller.
 *
 * Both write to audit_logs via recordProductEvent.
 */

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products } from "@/lib/db/schema";
import { recordProductEvent } from "@/lib/seller/audit";

async function loadReviewed(productId: string) {
  const [row] = await db
    .select({
      id: products.id,
      titleEn: products.titleEn,
      status: products.status,
      flaggedReasons: products.flaggedReasons,
    })
    .from(products)
    .where(and(eq(products.id, productId), eq(products.status, "review")))
    .limit(1);
  return row;
}

export async function approveProductReview(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const productId = String(formData.get("productId") ?? "");
  if (!productId) redirect("/admin/listings/review");
  const row = await loadReviewed(productId);
  if (!row) redirect("/admin/listings/review");

  await db
    .update(products)
    .set({
      status: "draft",
      restrictedGoodsFlag: false,
      flaggedReasons: null,
    })
    .where(eq(products.id, row.id));

  await recordProductEvent({
    actorId: admin.id,
    productId: row.id,
    action: "product.admin_approved",
    payload: { previousReasons: row.flaggedReasons ?? null },
  }).catch((e) => console.error("audit log failed for product.admin_approved", e));

  redirect("/admin/listings/review");
}

export async function rejectProductReview(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const productId = String(formData.get("productId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!productId || !reason) redirect("/admin/listings/review");
  const row = await loadReviewed(productId);
  if (!row) redirect("/admin/listings/review");

  const previous = Array.isArray(row.flaggedReasons) ? row.flaggedReasons : [];
  const next = [...previous, `Admin rejection: ${reason}`];

  await db
    .update(products)
    .set({
      status: "archived",
      flaggedReasons: next,
    })
    .where(eq(products.id, row.id));

  await recordProductEvent({
    actorId: admin.id,
    productId: row.id,
    action: "product.admin_rejected",
    payload: { reason, previousReasons: row.flaggedReasons ?? null },
  }).catch((e) => console.error("audit log failed for product.admin_rejected", e));

  redirect("/admin/listings/review");
}
