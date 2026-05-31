"use client";

/**
 * Cart icon + live count badge for the nav. Subscribes to the cart store in
 * isolation (so cart changes don't re-render the whole nav). The badge pulses
 * once when an item is added (Design System §13: scale 1 → 1.3 → 1).
 */

import { ShoppingBagOpen } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { useCart, useCartCount } from "@/lib/cart/store";
import { cn } from "@/lib/utils";

export function CartButton() {
  const count = useCartCount();
  const lastAddedAt = useCart((s) => s.lastAddedAt);
  const openDrawer = useCart((s) => s.openDrawer);
  const [pulse, setPulse] = useState(false);
  const prev = useRef<number | null>(null);

  useEffect(() => {
    if (lastAddedAt && prev.current !== null && lastAddedAt !== prev.current) {
      setPulse(true);
      const id = setTimeout(() => setPulse(false), 300);
      return () => clearTimeout(id);
    }
    prev.current = lastAddedAt;
  }, [lastAddedAt]);

  return (
    <button
      type="button"
      onClick={openDrawer}
      aria-label={count > 0 ? `Open cart, ${count} ${count === 1 ? "item" : "items"}` : "Open cart"}
      className="text-ink hover:bg-bone-d rounded-input relative inline-flex h-11 w-11 items-center justify-center"
    >
      <ShoppingBagOpen size={20} />
      {count > 0 && (
        <span
          className={cn(
            "bg-madder text-paper absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-pill px-1 text-[10px] font-semibold tabular-nums transition-transform duration-300 ease-[var(--ease-signature)]",
            pulse && "scale-[1.3]",
          )}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}
