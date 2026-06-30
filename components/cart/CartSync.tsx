"use client";

/**
 * <CartSync /> — keeps a signed-in buyer's cart in sync across devices.
 *
 * Mounted in the storefront layout with the server-resolved auth state.
 * For a signed-in buyer it (1) pulls the server cart on mount and merges it
 * with this device's local cart, then (2) mirrors every later change back to
 * the server so removes / quantity edits / clears propagate. Anonymous
 * buyers do nothing here — their cart stays in localStorage until they sign
 * in, at which point the merge carries it over.
 *
 * Renders nothing.
 */

import { useEffect } from "react";
import { useCart } from "@/lib/cart/store";
import { replaceServerCart, syncCart } from "@/lib/cart/sync";

export function CartSync({ isAuthenticated }: { isAuthenticated: boolean }) {
  // 1. Initial pull + merge, once local rehydration has finished (so we merge
  //    the real local cart, not an empty pre-hydration one).
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;

    const run = async () => {
      const merged = await syncCart(useCart.getState().items);
      if (!cancelled && merged) useCart.getState().replaceAll(merged);
    };

    if (useCart.persist.hasHydrated()) {
      void run();
      return () => {
        cancelled = true;
      };
    }
    const unsub = useCart.persist.onFinishHydration(() => void run());
    return () => {
      cancelled = true;
      unsub();
    };
  }, [isAuthenticated]);

  // 2. Mirror subsequent line changes to the server (signed-in only). We diff
  //    on the items reference so unrelated state (drawer open, badge pulse)
  //    doesn't trigger a write.
  useEffect(() => {
    if (!isAuthenticated) return;
    let prevItems = useCart.getState().items;
    return useCart.subscribe((state) => {
      if (state.items !== prevItems) {
        prevItems = state.items;
        void replaceServerCart(state.items);
      }
    });
  }, [isAuthenticated]);

  return null;
}
