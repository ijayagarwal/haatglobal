"use client";

/**
 * <CartSync /> — keeps a signed-in buyer's cart in sync across devices.
 *
 * Model: once signed in, the SERVER cart (carts + cart_items) is the source
 * of truth; localStorage is just this device's fast local copy. The old
 * version had a race — a mirror effect wrote this device's local cart to the
 * server the instant localStorage rehydrated, which could clobber what
 * another device had just added *before* the merge read it. So adds made on
 * one device vanished on the next.
 *
 * The corrected lifecycle, all in one effect so the ordering is guaranteed:
 *
 *   1. Initial merge (once, after rehydration). Union this device's local
 *      cart into the server cart — this is what carries an anonymous
 *      pre-login cart into the account. Paint the merged result. Only AFTER
 *      this resolves do we arm the mirror; nothing writes to the server
 *      before the merge has read it.
 *   2. Mirror local → server. Every later line change (add / remove /
 *      quantity / clear) replaces the server cart, so it's always current.
 *   3. Pull server → local on focus / tab-visible. Switching to another
 *      device and focusing it reflects edits made elsewhere — both adds and
 *      removes, because after the initial merge the server wins.
 *
 * Anonymous buyers do nothing here; their cart stays in localStorage until
 * they sign in, at which point step 1 carries it over.
 *
 * Renders nothing.
 */

import { useEffect } from "react";
import { useCart } from "@/lib/cart/store";
import { pullServerCart, replaceServerCart, syncCart } from "@/lib/cart/sync";

// Don't re-pull more than this often on rapid focus/visibility flips.
const PULL_THROTTLE_MS = 3000;

export function CartSync({ isAuthenticated }: { isAuthenticated: boolean }) {
  useEffect(() => {
    if (!isAuthenticated) return;

    let cancelled = false;
    // The mirror stays disarmed until the initial merge has persisted, so
    // hydration/merge churn never writes a stale local cart over the server.
    let armed = false;
    let lastPull = 0;

    async function initialMerge() {
      const merged = await syncCart(useCart.getState().items);
      if (cancelled) return;
      // replaceAll fires the store subscription, but `armed` is still false
      // so it doesn't echo back to the server — the merge already persisted.
      if (merged) useCart.getState().replaceAll(merged);
      armed = true;
      lastPull = Date.now();
    }

    async function pull() {
      if (cancelled || !armed) return;
      if (Date.now() - lastPull < PULL_THROTTLE_MS) return;
      lastPull = Date.now();
      const server = await pullServerCart();
      if (cancelled || server === null) return;
      useCart.getState().replaceAll(server);
    }

    // 1. Initial merge, after local rehydration finishes.
    let unsubHydration: (() => void) | undefined;
    if (useCart.persist.hasHydrated()) {
      void initialMerge();
    } else {
      unsubHydration = useCart.persist.onFinishHydration(() => void initialMerge());
    }

    // 2. Mirror local line changes to the server (armed only post-merge).
    const unsubStore = useCart.subscribe((state, prev) => {
      if (!armed || cancelled) return;
      if (state.items !== prev.items) void replaceServerCart(state.items);
    });

    // 3. Pull the server cart when this tab regains focus / becomes visible.
    const onFocus = () => void pull();
    const onVisible = () => {
      if (document.visibilityState === "visible") void pull();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      unsubHydration?.();
      unsubStore();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isAuthenticated]);

  return null;
}
