"use client";

/**
 * Cart page. Phase 1 renders the brand-voice empty state (nothing can be added
 * until products exist) and, defensively, a minimal line view if the store
 * holds items. The full cart — product cards, landed-cost summary, multi-seller
 * grouping, checkout — lands in Phase 3 (P3.C041-045).
 */

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { useCart, useCartCount } from "@/lib/cart/store";

export default function CartPage() {
  const items = useCart((s) => s.items);
  const count = useCartCount();
  const clear = useCart((s) => s.clear);

  return (
    <main className="mx-auto max-w-[1080px] px-6 py-16 md:px-8">
      <h1 className="font-serif text-h1 mb-8">Your cart</h1>

      {count === 0 ? (
        <Card>
          <EmptyState
            title="Your cart is waiting to be filled."
            description={
              <>
                Some places to begin:{" "}
                <Link
                  href="/c/handwoven-textiles"
                  className="text-ink underline underline-offset-2"
                >
                  Handwoven Textiles
                </Link>{" "}
                ·{" "}
                <Link
                  href="/collections/gi-treasures"
                  className="text-ink underline underline-offset-2"
                >
                  GI Treasures
                </Link>{" "}
                ·{" "}
                <Link href="/stories" className="text-ink underline underline-offset-2">
                  This Week's Stories
                </Link>
              </>
            }
            action={
              <Button asChild>
                <Link href="/c">Explore the marketplace</Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <Card>
          <p className="text-body text-ink">
            {count} {count === 1 ? "item" : "items"} held.
          </p>
          <p className="text-body-sm text-stone mt-2">
            Product details, landed-cost pricing, and checkout arrive in Phase 3. Your cart is saved
            on this device until then.
          </p>
          <ul className="text-caption text-stone mt-4 flex flex-col gap-1 font-mono">
            {items.map((i) => (
              <li key={`${i.productId}:${i.variantId ?? ""}`}>
                {i.productId}
                {i.variantId ? ` · ${i.variantId}` : ""} × {i.quantity}
              </li>
            ))}
          </ul>
          <Button variant="secondary" className="mt-6" onClick={() => clear()}>
            Clear cart
          </Button>
        </Card>
      )}
    </main>
  );
}
