/**
 * Client-side glue shared by every payment method's "book the order" step.
 *
 *   • checkoutLinesFrom(items) — the cart store's lines in the shape every
 *     checkout server action accepts (lib/checkout/lines.ts). One mapping, so
 *     a field added to a line (e.g. resaleLinkId) can't be forgotten by one
 *     payment method and silently priced differently by another.
 *   • bookOrder(input) — createOrder with a short retry when the server could
 *     not reach the PSP to confirm the payment. createOrder is idempotent on
 *     the intent id, so retrying can never create two orders, and the buyer
 *     never has to pay a second time to recover from a network blip.
 */

import type { CartItem } from "@/lib/cart/store";
import { type CreateOrderResult, createOrder } from "@/lib/orders/create";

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

const RETRY_DELAYS_MS = [1500, 3000, 6000];

export async function bookOrder(
  input: Parameters<typeof createOrder>[0],
): Promise<CreateOrderResult> {
  let result = await createOrder(input);
  for (const delay of RETRY_DELAYS_MS) {
    if (result.ok || result.reason !== "payment_unconfirmed") return result;
    await new Promise((resolve) => setTimeout(resolve, delay));
    result = await createOrder(input);
  }
  return result;
}
