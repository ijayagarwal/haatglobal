"use client";

/**
 * Rehydrates the persisted cart once on mount. Renders nothing. Mounted in the
 * root layout so the cart (and its nav badge) reflect localStorage after the
 * client takes over — without causing an SSR hydration mismatch (the store
 * uses skipHydration).
 */

import { useCartHydration } from "@/lib/cart/store";

export function CartHydrator() {
  useCartHydration();
  return null;
}
