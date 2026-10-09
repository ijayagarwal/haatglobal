/**
 * Types-only sibling for `lib/cart/server-view.ts`.
 *
 * Next.js "use server" files may only export async functions at runtime;
 * type aliases must live somewhere else so they can be imported by client
 * components (which can't directly import a "use server" module without
 * tree-shaking the action surface).
 */

import type { Currency } from "@/lib/fx/types";
import type { CartBundleCost, CartBundleMiss } from "@/lib/pricing/cart-landed";

export type CartLineInput = {
  productId: string;
  variantId?: string;
  qty: number;
  /** Set when the line was added from an ambassador's resale page. The
   *  server re-validates the link and prices the line at the link's price. */
  resaleLinkId?: string;
};

export type CartLineView = {
  key: string;
  productId: string;
  variantId?: string;
  qty: number;
  titleEn: string;
  slug: string;
  unitPriceInrMinor: number;
  weightG: number | null;
  hsCode: string | null;
  primaryPhotoUrl: string | null;
  sellerId: string;
  sellerName: string;
  variantLabel: string | null;
  /** Present only when the line's resale link is valid and priced. */
  resaleLinkId?: string;
  /** The reseller who curated this line ("Picked for you by …"). */
  resellerName?: string | null;
  subtotalMinor: number;
  dutyMinor: number;
};

export type CartBundleView = {
  sellerId: string;
  sellerName: string;
  lines: CartLineView[];
  cost: CartBundleCost | null;
  miss: CartBundleMiss | null;
};

export type CartView = {
  bundles: CartBundleView[];
  subtotalMinor: number;
  shippingMinor: number;
  dutyMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: Currency;
  allDdp: boolean;
  stale: Array<{
    key: string;
    reason: "unpublished" | "out_of_stock" | "not_found" | "wholesale_only";
    title: string;
  }>;
};
