"use server";

/**
 * Admin catalogue actions from /admin/products.
 *
 * "Take down" moves a live listing into the review queue with a reason the
 * seller sees in their editor (the same restricted-goods hold the automated
 * scanners use), so it disappears from the storefront immediately and can't
 * be re-published until an admin approves it from the review queue. Nothing
 * is deleted; order history is untouched.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products } from "@/lib/db/schema";
import { recordProductEvent } from "@/lib/seller/audit";

export type AdminProductState = { ok: boolean; message?: string } | null;

const takeDownSchema = z.object({
  productId: z.string().uuid(),
  reason: z.string().trim().min(8, "Give the seller a reason they can act on.").max(400),
});

export async function takeDownProduct(
  _prev: AdminProductState,
  form: FormData,
): Promise<AdminProductState> {
  const admin = await requireAdmin("/admin/products");
  const parsed = takeDownSchema.safeParse({
    productId: form.get("productId"),
    reason: form.get("reason"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };

  const [row] = await db
    .select({ id: products.id, status: products.status, slug: products.slug })
    .from(products)
    .where(eq(products.id, parsed.data.productId))
    .limit(1);
  if (!row) return { ok: false, message: "Listing not found." };
  if (row.status === "review") return { ok: false, message: "Already held for review." };

  await db
    .update(products)
    .set({
      status: "review",
      restrictedGoodsFlag: true,
      flaggedReasons: [`Held by haat: ${parsed.data.reason}`],
    })
    .where(eq(products.id, row.id));
  await recordProductEvent({
    actorId: admin.id,
    productId: row.id,
    action: "product.admin_taken_down",
    payload: { reason: parsed.data.reason, previousStatus: row.status },
  }).catch(() => {});

  revalidatePath("/admin/products");
  if (row.slug) revalidatePath(`/products/${row.slug}`);
  return { ok: true, message: "Taken down — it's in the review queue with your reason." };
}
