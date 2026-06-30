import { describe, expect, it } from "vitest";
import { cartLineKey, mergeCartItems } from "@/lib/cart/merge";
import type { CartItem } from "@/lib/cart/store";

function item(productId: string, quantity: number, variantId?: string): CartItem {
  return { productId, quantity, variantId, addedAt: 1 };
}

describe("cartLineKey", () => {
  it("distinguishes variants and treats missing variant as empty", () => {
    expect(cartLineKey("p1")).toBe("p1:");
    expect(cartLineKey("p1", "v1")).toBe("p1:v1");
    expect(cartLineKey("p1", undefined)).toBe("p1:");
  });
});

describe("mergeCartItems", () => {
  it("returns the local cart when the server cart is empty", () => {
    const local = [item("p1", 2)];
    expect(mergeCartItems(local, [])).toEqual(local);
  });

  it("adopts the server cart on a fresh device (empty local)", () => {
    const server = [item("p1", 3), item("p2", 1)];
    expect(mergeCartItems([], server)).toEqual(server);
  });

  it("takes the max quantity on a shared line (never loses items)", () => {
    const merged = mergeCartItems([item("p1", 1)], [item("p1", 4)]);
    expect(merged).toHaveLength(1);
    expect(merged[0].quantity).toBe(4);
  });

  it("keeps a local-only line and a server-only line", () => {
    const merged = mergeCartItems([item("local", 2)], [item("server", 1)]);
    const keys = merged.map((m) => cartLineKey(m.productId, m.variantId)).sort();
    expect(keys).toEqual(["local:", "server:"]);
  });

  it("treats the same product with different variants as separate lines", () => {
    const merged = mergeCartItems([item("p1", 1, "red")], [item("p1", 1, "blue")]);
    expect(merged).toHaveLength(2);
  });

  it("prefers the server display snapshot on a shared line", () => {
    const local: CartItem = { ...item("p1", 1), displayTitle: "stale" };
    const server: CartItem = { ...item("p1", 2), displayTitle: "fresh" };
    const [merged] = mergeCartItems([local], [server]);
    expect(merged.displayTitle).toBe("fresh");
    expect(merged.quantity).toBe(2);
  });
});
