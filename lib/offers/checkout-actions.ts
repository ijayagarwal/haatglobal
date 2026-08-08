"use server";

/**
 * Checkout-side discount action.
 *
 * `previewDiscountCode` tells the buyer what a code is worth BEFORE they pay.
 * It is only ever a preview: createOrder re-resolves the same code against
 * the subtotal it's about to charge, so the number here can't be trusted into
 * the order — and doesn't need to be.
 *
 * The subtotal comes from the client, which means a tampered call could
 * preview a discount against an inflated basket. That's harmless: the preview
 * is display-only, and the real evaluation at order time uses the
 * server-loaded cart.
 */

import { getProfile } from "@/lib/auth/session";
import { resolveDiscountForCart } from "./queries";

export type PreviewDiscountResult =
  | { ok: true; code: string; amountMinor: number }
  | { ok: false; message: string };

export async function previewDiscountCode(input: {
  code: string;
  subtotalMinor: number;
  currency: string;
}): Promise<PreviewDiscountResult> {
  if (typeof input?.code !== "string") {
    return { ok: false, message: "Enter a code." };
  }
  const subtotalMinor = Number(input.subtotalMinor);
  if (!Number.isFinite(subtotalMinor) || subtotalMinor < 0) {
    return { ok: false, message: "Add something to your basket first." };
  }

  const profile = await getProfile();
  const result = await resolveDiscountForCart({
    code: input.code,
    subtotalMinor,
    currency: String(input.currency ?? ""),
    userId: profile?.id ?? null,
  });
  if (!result.ok) return { ok: false, message: result.message };

  return { ok: true, code: result.discount.code, amountMinor: result.discount.amountMinor };
}
