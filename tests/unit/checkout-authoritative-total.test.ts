import { describe, expect, it, vi } from "vitest";

/**
 * The bug this guards: payCheckout used to take `amountMinor` from the browser
 * and charge it, while createOrder separately recomputed the real total from
 * the cart. Nothing compared the two, so a tampered client could pay one rupee
 * for an order recorded at full price and marked paid.
 *
 * These tests pin the property that closes it — the total is derived from the
 * cart, never accepted from the caller.
 */

const loadCartView = vi.fn();
const resolveDiscountForCart = vi.fn();

vi.mock("@/lib/cart/server-view", () => ({
  loadCartView: (...a: unknown[]) => loadCartView(...a),
}));
vi.mock("@/lib/offers/queries", () => ({
  resolveDiscountForCart: (...a: unknown[]) => resolveDiscountForCart(...a),
}));

const { computeAuthoritativeTotal } = await import("@/lib/checkout/authoritative-total");

const LINES = [{ productId: "11111111-1111-1111-1111-111111111111", qty: 1 }];

function cart(totalMinor: number, subtotalMinor = totalMinor) {
  return {
    bundles: [{ cost: { totalMinor } }],
    subtotalMinor,
    totalMinor,
    currency: "USD" as const,
  };
}

describe("computeAuthoritativeTotal", () => {
  it("returns the cart's own total, not anything a caller supplied", () => {
    loadCartView.mockResolvedValue(cart(30_000));
    return computeAuthoritativeTotal({
      lines: LINES,
      buyerCountry: "US",
      buyerCurrency: "USD",
    }).then((r) => {
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.totalMinor).toBe(30_000);
    });
  });

  it("accepts a discount code but never a discount amount", async () => {
    loadCartView.mockResolvedValue(cart(30_000));
    resolveDiscountForCart.mockResolvedValue({ ok: true, discount: { amountMinor: 5_000 } });

    const r = await computeAuthoritativeTotal({
      lines: LINES,
      buyerCountry: "US",
      buyerCurrency: "USD",
      discountCode: "WELCOME",
    });

    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.totalMinor).toBe(25_000);
      expect(r.discountMinor).toBe(5_000);
    }
    // The resolver is asked what the code is worth against the server's own
    // subtotal. A client-stated worth never enters the calculation.
    const call = resolveDiscountForCart.mock.calls.at(-1)?.[0];
    expect(call.code).toBe("WELCOME");
    expect(call.subtotalMinor).toBe(30_000);
  });

  it("drops an invalid code to no discount rather than failing", async () => {
    loadCartView.mockResolvedValue(cart(30_000));
    resolveDiscountForCart.mockResolvedValue({ ok: false, message: "That code isn't valid." });

    const r = await computeAuthoritativeTotal({
      lines: LINES,
      buyerCountry: "US",
      buyerCurrency: "USD",
      discountCode: "MADEUP",
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.totalMinor).toBe(30_000);
  });

  it("never produces a negative charge", async () => {
    // A discount worth more than the cart must clamp at zero; some PSPs read
    // a negative amount as a refund.
    loadCartView.mockResolvedValue(cart(2_000));
    resolveDiscountForCart.mockResolvedValue({ ok: true, discount: { amountMinor: 9_999 } });

    const r = await computeAuthoritativeTotal({
      lines: LINES,
      buyerCountry: "US",
      buyerCurrency: "USD",
      discountCode: "BIG",
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.totalMinor).toBe(0);
  });

  it("refuses an empty cart", async () => {
    loadCartView.mockResolvedValue({
      bundles: [],
      subtotalMinor: 0,
      totalMinor: 0,
      currency: "USD",
    });
    const r = await computeAuthoritativeTotal({
      lines: [],
      buyerCountry: "US",
      buyerCurrency: "USD",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("cart_empty");
  });

  it("refuses when a seller can't ship to the destination", async () => {
    loadCartView.mockResolvedValue({
      bundles: [{ cost: null }],
      subtotalMinor: 0,
      totalMinor: 0,
      currency: "USD",
    });
    const r = await computeAuthoritativeTotal({
      lines: LINES,
      buyerCountry: "OTHER",
      buyerCurrency: "USD",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("cart_unavailable");
  });
});
