/**
 * bookOrder — createOrder with a short retry when the server could not reach
 * the PSP to confirm the payment. createOrder is idempotent on the intent id,
 * so retrying can never create two orders, and the buyer never has to pay a
 * second time to recover from a network blip. Shared by every payment
 * method's "book the order" step.
 */

import { type CreateOrderResult, createOrder } from "@/lib/orders/create";

export { checkoutLinesFrom } from "@/lib/cart/lines";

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
