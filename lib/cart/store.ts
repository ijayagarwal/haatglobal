"use client";

/**
 * Cart store — client-side, localStorage-persisted (Zustand).
 *
 * Holds line references (product + variant + quantity); full product details
 * are fetched at render time so the cart always reflects live price/stock.
 * Server-side sync to the cart_items table (merge on login) lands in Phase 3
 * (P3.C041-045); the table exists now (P1.C082).
 *
 * Hydration: persist uses skipHydration so SSR renders an empty cart and the
 * client rehydrates after mount — preventing hydration mismatch on the nav
 * count badge. Call useCartHydration() once near the root.
 */

import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type CartItem = {
  productId: string;
  variantId?: string;
  quantity: number;
  /** Seller the item belongs to — drives multi-seller grouping in Phase 3. */
  sellerId?: string;
  /**
   * Display snapshot — title/photo/price/slug at the moment of add. The cart
   * drawer reads these so it can render instantly without a server fetch;
   * the full /cart page (P3.C041) re-reads from the DB for live price + stock.
   * Optional so old persisted carts (Phase-1 callers) don't crash.
   */
  displayTitle?: string;
  displayPhotoUrl?: string;
  displayPriceInr?: number;
  displaySlug?: string;
  /** Variant label snapshot (e.g. "Maroon · M"); shown beside the title. */
  displayVariantLabel?: string;
  /**
   * Set when the line was added from an ambassador's resale page
   * (/r/[code]). The server re-validates it and prices the line at that
   * link's price; adding the same piece from the normal product page clears
   * it, so the most recent context wins.
   */
  resaleLinkId?: string;
  addedAt: number;
};

type CartState = {
  items: CartItem[];
  /** Bumps each time an item is added — drives the badge pulse animation. */
  lastAddedAt: number | null;
  /** Drawer visibility — auto-opened on add, closed by the user. */
  drawerOpen: boolean;
  add: (item: Omit<CartItem, "addedAt" | "quantity"> & { quantity?: number }) => void;
  remove: (productId: string, variantId?: string) => void;
  setQuantity: (productId: string, quantity: number, variantId?: string) => void;
  clear: () => void;
  /** Replace the entire line set — used by cross-device server sync. */
  replaceAll: (items: CartItem[]) => void;
  openDrawer: () => void;
  closeDrawer: () => void;
};

function sameLine(a: CartItem, productId: string, variantId?: string) {
  return a.productId === productId && a.variantId === variantId;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      lastAddedAt: null,
      drawerOpen: false,
      add: (input) =>
        set((state) => {
          const qty = input.quantity ?? 1;
          const existing = state.items.find((i) => sameLine(i, input.productId, input.variantId));
          const items = existing
            ? state.items.map((i) =>
                sameLine(i, input.productId, input.variantId)
                  ? // Keep the latest display snapshot — the seller may have
                    // updated the hero/title/price since first add. The
                    // resale link follows the latest add too: adding from
                    // the normal product page clears a reseller's price.
                    {
                      ...i,
                      ...input,
                      resaleLinkId: input.resaleLinkId,
                      quantity: i.quantity + qty,
                    }
                  : i,
              )
            : [...state.items, { ...input, quantity: qty, addedAt: Date.now() }];
          return { items, lastAddedAt: Date.now(), drawerOpen: true };
        }),
      remove: (productId, variantId) =>
        set((state) => ({
          items: state.items.filter((i) => !sameLine(i, productId, variantId)),
        })),
      setQuantity: (productId, quantity, variantId) =>
        set((state) => ({
          items:
            quantity <= 0
              ? state.items.filter((i) => !sameLine(i, productId, variantId))
              : state.items.map((i) =>
                  sameLine(i, productId, variantId) ? { ...i, quantity } : i,
                ),
        })),
      clear: () => set({ items: [], lastAddedAt: null, drawerOpen: false }),
      // Server-sync entry point: adopt the merged cart without opening the
      // drawer or pulsing the badge (it's a silent reconciliation, not an add).
      replaceAll: (items) => set({ items }),
      openDrawer: () => set({ drawerOpen: true }),
      closeDrawer: () => set({ drawerOpen: false }),
    }),
    { name: "haat-cart", skipHydration: true },
  ),
);

/** Total item count (sum of quantities). Use in the nav badge. */
export function useCartCount(): number {
  return useCart((s) => s.items.reduce((n, i) => n + i.quantity, 0));
}

/**
 * Rehydrate the persisted cart on mount. Mount once (root layout / a client
 * boundary). Without this, skipHydration leaves the store empty.
 */
export function useCartHydration() {
  useEffect(() => {
    useCart.persist.rehydrate();
  }, []);
}
