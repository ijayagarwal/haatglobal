"use server";

/**
 * loadCartView — the cart summary the browser asks for (/cart, /checkout).
 *
 * A thin public wrapper over lib/cart/build-view.ts → buildCartView, which
 * does all the work. This is the only part of it a browser can call, and it
 * returns only the buyer-safe view: never a reseller's margin or a seller's
 * price. Server code that needs those (createOrder) calls buildCartView
 * directly.
 */

import type { Currency } from "@/lib/fx/types";
import { buildCartView } from "./build-view";
import type { CartLineInput, CartView } from "./view-types";

export async function loadCartView(input: {
  lines: CartLineInput[];
  buyerCountry: string;
  buyerCurrency: Currency;
}): Promise<CartView> {
  const { view } = await buildCartView(input);
  return view;
}
