import { beforeEach, describe, expect, it } from "vitest";
import { useCart } from "@/lib/cart/store";

const count = () => useCart.getState().items.reduce((n, i) => n + i.quantity, 0);

beforeEach(() => {
  useCart.getState().clear();
  localStorage.clear();
});

describe("cart store", () => {
  it("adds an item with quantity 1 by default", () => {
    useCart.getState().add({ productId: "p1" });
    expect(useCart.getState().items).toHaveLength(1);
    expect(count()).toBe(1);
  });

  it("increments quantity when the same line is added again", () => {
    useCart.getState().add({ productId: "p1", quantity: 2 });
    useCart.getState().add({ productId: "p1", quantity: 3 });
    expect(useCart.getState().items).toHaveLength(1);
    expect(count()).toBe(5);
  });

  it("treats different variants as separate lines", () => {
    useCart.getState().add({ productId: "p1", variantId: "red" });
    useCart.getState().add({ productId: "p1", variantId: "blue" });
    expect(useCart.getState().items).toHaveLength(2);
    expect(count()).toBe(2);
  });

  it("setQuantity to 0 removes the line", () => {
    useCart.getState().add({ productId: "p1", quantity: 2 });
    useCart.getState().setQuantity("p1", 0);
    expect(useCart.getState().items).toHaveLength(0);
  });

  it("remove drops only the matching line", () => {
    useCart.getState().add({ productId: "p1" });
    useCart.getState().add({ productId: "p2" });
    useCart.getState().remove("p1");
    expect(useCart.getState().items.map((i) => i.productId)).toEqual(["p2"]);
  });

  it("bumps lastAddedAt on add (drives the badge pulse)", () => {
    expect(useCart.getState().lastAddedAt).toBeNull();
    useCart.getState().add({ productId: "p1" });
    expect(useCart.getState().lastAddedAt).toBeTypeOf("number");
  });

  it("persists to localStorage under the haat-cart key", () => {
    useCart.getState().add({ productId: "p1", quantity: 2 });
    const raw = localStorage.getItem("haat-cart");
    expect(raw).toBeTruthy();
    expect(raw).toContain("p1");
  });
});
