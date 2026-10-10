/**
 * The one shape a cart line takes on its way to a server action.
 *
 * Every checkout entry point — the summary refresh, each PSP's "open a
 * payment" action, and createOrder — receives lines in this shape and prices
 * them itself. A line names WHAT is being bought, never what it costs.
 *
 * `resaleLinkId` marks a line added from an ambassador's resale page; the
 * server re-validates it and applies that link's price (lib/ambassadors).
 * An unknown, paused or mismatched link silently prices at the normal haat
 * price — a stale link must never block a checkout.
 *
 * Plain module (no "use server") so client components can import the schema.
 */

import { z } from "zod";

export const checkoutLineSchema = z.object({
  productId: z.string().uuid(),
  variantId: z
    .string()
    .uuid()
    .nullish()
    .transform((v) => v ?? undefined),
  qty: z.number().int().min(1).max(99),
  resaleLinkId: z
    .string()
    .uuid()
    .nullish()
    .transform((v) => v ?? undefined),
});

export const checkoutLinesSchema = z
  .array(checkoutLineSchema)
  .min(1, "There's nothing to pay for.")
  .max(50);

export type CheckoutLine = z.infer<typeof checkoutLineSchema>;
