/**
 * Destination → payment-method routing.
 *
 * Pure + env-free so the checkout client component and the server-side order
 * guard share ONE rule. A client-only restriction isn't a restriction: it
 * decides what the picker renders, but a crafted request could still book an
 * India order against a foreign gateway. createOrder re-checks with the same
 * function.
 *
 * The rule: India settles in INR on domestic rails (UPI / cards / netbanking)
 * through Razorpay, and nothing else. Every other destination keeps the full
 * enabled set.
 */

export type PaymentMethodName = "razorpay" | "stripe" | "paypal" | "mock";

/** Destinations that must settle through a single domestic gateway. */
const DOMESTIC_ONLY: Record<string, PaymentMethodName> = {
  IN: "razorpay",
};

/**
 * The methods actually offerable for a destination, given what's configured.
 *
 * If the destination's required gateway isn't among the enabled methods (dev
 * with PAYMENT_PROVIDER=mock, or a misconfigured deploy), the full set is
 * returned rather than an empty picker — an unreachable checkout is worse
 * than a relaxed one, and the env validator is what guards production.
 */
export function methodsForDestination(
  country: string | null | undefined,
  enabled: readonly PaymentMethodName[],
): PaymentMethodName[] {
  const required = country ? DOMESTIC_ONLY[country] : undefined;
  if (!required) return [...enabled];
  const restricted = enabled.filter((m) => m === required);
  return restricted.length > 0 ? restricted : [...enabled];
}

/**
 * Server-side gate: may this destination book against this provider?
 *
 * `mock` passes here — it's the dev/test rail and never moves money. Whether
 * the mock rail is acceptable AT ALL on this deployment is a separate rule
 * (lib/checkout/verify-payment.ts → mockPaymentsAllowed), which createOrder
 * applies before booking: on a live deployment a "mock" order is refused.
 */
export function isMethodAllowedForDestination(
  country: string | null | undefined,
  method: PaymentMethodName,
  enabled: readonly PaymentMethodName[],
): boolean {
  if (method === "mock") return true;
  return methodsForDestination(country, enabled).includes(method);
}
