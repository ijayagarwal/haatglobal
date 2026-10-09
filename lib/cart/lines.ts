/**
 * The cart store's lines in the shape every server-side cart/checkout entry
 * point accepts (lib/checkout/lines.ts). One mapping for every caller, so a
 * field added to a line (e.g. resaleLinkId) can't be forgotten by one
 * surface and priced differently by another. Pure; client-safe.
 */

import type { CartItem } from "./store";

export type CheckoutLinePayload = {
  productId: string;
  variantId?: string;
  qty: number;
  resaleLinkId?: string;
};

export function checkoutLinesFrom(items: CartItem[]): CheckoutLinePayload[] {
  return items.map((i) => ({
    productId: i.productId,
    variantId: i.variantId,
    qty: i.quantity,
    resaleLinkId: i.resaleLinkId,
  }));
}
