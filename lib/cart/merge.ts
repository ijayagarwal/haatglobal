/**
 * Cart merge — pure logic for reconciling a buyer's local (this-device)
 * cart with their server cart so it follows them across devices.
 *
 * Union by line (product + variant), taking the MAX quantity per line: the
 * guiding principle is "never silently lose an item a buyer added". Server
 * lines win on display fields (they're a fresh DB read); a line that exists
 * only locally (e.g. an anonymous add made just before signing in) is carried
 * over with its client snapshot. Pure so it's unit-tested without a DB.
 */

import type { CartItem } from "./store";

export function cartLineKey(productId: string, variantId?: string | null): string {
  return `${productId}:${variantId ?? ""}`;
}

export function mergeCartItems(local: CartItem[], server: CartItem[]): CartItem[] {
  const byKey = new Map<string, CartItem>();
  for (const s of server) byKey.set(cartLineKey(s.productId, s.variantId), s);
  for (const l of local) {
    const key = cartLineKey(l.productId, l.variantId);
    const existing = byKey.get(key);
    byKey.set(
      key,
      existing
        ? // Shared line: server display + the larger quantity. A resale link
          // on either side survives (this device may have just come from a
          // reseller's page).
          {
            ...existing,
            quantity: Math.max(existing.quantity, l.quantity),
            resaleLinkId: l.resaleLinkId ?? existing.resaleLinkId,
          }
        : // Local-only line (e.g. anonymous add before login): keep it.
          l,
    );
  }
  return [...byKey.values()];
}
