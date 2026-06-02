"use server";

/**
 * Back-in-stock subscription action — Plan P5.C068.
 *
 * Buyer clicks "Notify me when this is back" on a sold-out
 * variant. The action upserts a row in back_in_stock_subscriptions
 * keyed (userId, variantId). Re-subscribing on the same variant
 * clears any prior notifiedAt so the next stockout fires fresh.
 *
 * Seller-side stock-update hook (which fans out emails to these
 * rows) lands in the variant-edit flow polish pass. For now the
 * subscribe path is the user-visible deliverable.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { backInStockSubscriptions, productVariants } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";

export type SubscribeBackInStockState = {
  ok: boolean;
  message?: string;
};

const schema = z.object({
  variantId: z.string().uuid(),
  productSlug: z
    .string()
    .max(200)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
});

export async function subscribeBackInStock(
  _prev: SubscribeBackInStockState | undefined,
  form: FormData,
): Promise<SubscribeBackInStockState> {
  const profile = await requireUser("/");

  const parsed = schema.safeParse({
    variantId: form.get("variantId"),
    productSlug: form.get("productSlug") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid request." };
  }
  const input = parsed.data;

  const [variant] = await db
    .select({ id: productVariants.id })
    .from(productVariants)
    .where(eq(productVariants.id, input.variantId))
    .limit(1);
  if (!variant) {
    return { ok: false, message: "Variant not found." };
  }

  try {
    await db
      .insert(backInStockSubscriptions)
      .values({ userId: profile.id, variantId: input.variantId })
      .onConflictDoUpdate({
        target: [backInStockSubscriptions.userId, backInStockSubscriptions.variantId],
        // Re-subscribing clears the prior notification stamp so the
        // next stockout fires for this buyer again.
        set: { notifiedAt: null, updatedAt: new Date() },
      });
  } catch (err) {
    captureException(err, {
      area: "wishlist",
      action: "subscribe-back-in-stock",
      variantId: input.variantId,
    });
    return { ok: false, message: "Couldn't sign up for alerts — please try again." };
  }

  log.info({ userId: profile.id, variantId: input.variantId }, "back-in-stock subscription saved");

  if (input.productSlug) {
    revalidatePath(`/products/${input.productSlug}`);
  }
  return { ok: true, message: "We'll email you when this variant comes back." };
}
