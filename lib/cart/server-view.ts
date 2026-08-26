"use server";

/**
 * loadCartView — the server side of the /cart page (P3.C041-C045).
 *
 * Cart state lives client-side (Zustand + localStorage in lib/cart/store.ts)
 * so anonymous buyers can shop without friction. The /cart UI sends the
 * full client cart up to this server action and gets back a fully hydrated,
 * per-seller-bundled, landed-cost-priced view.
 *
 * Why a single round-trip rather than per-line fetches:
 *   • Stock + status + per-seller grouping all need DB reads anyway.
 *   • Per-seller bundle landed cost needs *all* of a seller's lines at
 *     once (single shipping quote, bundle de-minimis, bundle VAT).
 *   • One server boundary per cart change is the simplest mental model.
 *
 * Stale lines (product unpublished, variant out of stock, gone) are
 * returned as `staleLineKeys` for the client to remove from the store.
 * Toasts are surfaced client-side per key so each removal is honest.
 *
 * Variants: a line's `variantId` is honoured if the product still has
 * matching variants; if the product no longer has variants we charge the
 * base price and clear the variantId. If it has variants but the requested
 * one is missing or out of stock, the line is marked stale.
 */

import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { productMedia, products, productVariants, sellers, users } from "@/lib/db/schema";
import { getFxProvider } from "@/lib/fx";
import type { Currency } from "@/lib/fx/types";
import { getLogisticsProvider } from "@/lib/integrations/logistics";
import type { LogisticsRateResult } from "@/lib/integrations/logistics/types";
import { calculateBundleLandedCost } from "@/lib/pricing/cart-landed";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import type { CartBundleView, CartLineInput, CartLineView, CartView } from "./view-types";

const MAX_LINES = 50;

export async function loadCartView(input: {
  lines: CartLineInput[];
  buyerCountry: string;
  buyerCurrency: Currency;
}): Promise<CartView> {
  const cleaned = input.lines
    .filter((l) => Number.isInteger(l.qty) && l.qty > 0 && l.qty < 100)
    .slice(0, MAX_LINES);
  if (cleaned.length === 0) {
    return emptyView(input.buyerCurrency);
  }

  const productIds = Array.from(new Set(cleaned.map((l) => l.productId)));

  // Three IN-queries fanned out in parallel.
  const [productRows, variantRows, mediaRows] = await Promise.all([
    db
      .select({
        id: products.id,
        slug: products.slug,
        status: products.status,
        titleEn: products.titleEn,
        basePriceInr: products.basePriceInr,
        stockQty: products.stockQty,
        madeToOrder: products.madeToOrder,
        weightG: products.weightG,
        hsCode: products.hsCode,
        sellerId: products.sellerId,
        sellerName: users.name,
        sellerBusinessName: sellers.businessName,
      })
      .from(products)
      .innerJoin(sellers, eq(sellers.id, products.sellerId))
      .leftJoin(users, eq(users.id, sellers.userId))
      .where(inArray(products.id, productIds)),
    db
      .select({
        id: productVariants.id,
        productId: productVariants.productId,
        label: productVariants.label,
        priceDeltaInr: productVariants.priceDeltaInr,
        available: productVariants.available,
        stock: productVariants.stock,
      })
      .from(productVariants)
      .where(inArray(productVariants.productId, productIds)),
    db
      .select({
        productId: productMedia.productId,
        storagePath: productMedia.storagePath,
        url: productMedia.url,
      })
      .from(productMedia)
      .where(inArray(productMedia.productId, productIds)),
  ]);

  const productById = new Map(productRows.map((p) => [p.id, p]));
  const variantsByProduct = new Map<string, typeof variantRows>();
  for (const v of variantRows) {
    const list = variantsByProduct.get(v.productId) ?? [];
    list.push(v);
    variantsByProduct.set(v.productId, list);
  }
  const photoByProduct = new Map<string, string>();
  for (const m of mediaRows) {
    if (!photoByProduct.has(m.productId)) {
      photoByProduct.set(m.productId, m.url ?? productPhotoPublicUrl(m.storagePath));
    }
  }

  // --- Walk lines, mark stale, group by seller. ---
  const stale: CartView["stale"] = [];
  const sellerGroups = new Map<
    string,
    {
      sellerId: string;
      sellerName: string;
      lines: Array<{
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
        variantLabel: string | null;
      }>;
    }
  >();

  for (const l of cleaned) {
    const key = lineKey(l);
    const product = productById.get(l.productId);
    if (!product) {
      stale.push({ key, reason: "not_found", title: "Item" });
      continue;
    }
    if (product.status !== "published") {
      stale.push({ key, reason: "unpublished", title: product.titleEn });
      continue;
    }

    const productVariantList = variantsByProduct.get(l.productId) ?? [];
    let variantPriceDelta = 0;
    let variantLabel: string | null = null;
    let variantIdOut: string | undefined;

    if (productVariantList.length > 0) {
      if (!l.variantId) {
        // Product gained variants since the client added the base SKU — the
        // line is stale because we can't honestly pick one for them.
        stale.push({ key, reason: "out_of_stock", title: product.titleEn });
        continue;
      }
      const v = productVariantList.find((x) => x.id === l.variantId);
      if (!v) {
        stale.push({ key, reason: "out_of_stock", title: product.titleEn });
        continue;
      }
      if (!v.available || v.stock < l.qty) {
        stale.push({ key, reason: "out_of_stock", title: product.titleEn });
        continue;
      }
      variantPriceDelta = v.priceDeltaInr ?? 0;
      variantLabel = v.label;
      variantIdOut = v.id;
    } else if (l.variantId) {
      // Client requested a variant on a product that no longer has any —
      // charge the base price, clear the variant.
      variantIdOut = undefined;
    }

    // Product-level stock — no-variant listings with finite ready stock.
    // NULL stockQty (legacy listings) and made-to-order never go stale.
    if (
      productVariantList.length === 0 &&
      !product.madeToOrder &&
      product.stockQty !== null &&
      product.stockQty < l.qty
    ) {
      stale.push({ key, reason: "out_of_stock", title: product.titleEn });
      continue;
    }

    const unitPriceInrMinor = (product.basePriceInr ?? 0) + variantPriceDelta;
    const sellerKey = product.sellerId;
    const group = sellerGroups.get(sellerKey) ?? {
      sellerId: sellerKey,
      sellerName: sellerDisplayName({
        businessName: product.sellerBusinessName,
        personalName: product.sellerName,
      }),
      lines: [],
    };
    group.lines.push({
      key,
      productId: l.productId,
      variantId: variantIdOut,
      qty: l.qty,
      titleEn: product.titleEn,
      slug: product.slug ?? "",
      unitPriceInrMinor,
      weightG: product.weightG,
      hsCode: product.hsCode,
      primaryPhotoUrl: photoByProduct.get(product.id) ?? null,
      variantLabel,
    });
    sellerGroups.set(sellerKey, group);
  }

  // --- Per-bundle landed cost. ---
  const fx = await getFxProvider().getRates();
  const bundles: CartBundleView[] = [];
  let subtotalMinor = 0;
  let shippingMinor = 0;
  let dutyMinor = 0;
  let taxMinor = 0;
  let totalMinor = 0;
  let allDdp = true;

  const provider = getLogisticsProvider();
  for (const group of sellerGroups.values()) {
    // Per-bundle pre-fetched shipping quote so Xindus / a future real
    // carrier flows through. Computed against the bundle's total weight
    // + declared value (rolled up from line subtotals). If the provider
    // errors, calculateBundleLandedCost falls back to the sync mock.
    const bundleWeightG = group.lines.reduce((s, l) => s + (l.weightG ?? 0) * l.qty, 0);
    const bundleDeclaredInrMinor = group.lines.reduce((s, l) => s + l.unitPriceInrMinor * l.qty, 0);
    let shippingQuoteOverride: LogisticsRateResult | undefined;
    if (bundleWeightG > 0) {
      try {
        shippingQuoteOverride = await provider.getRate({
          fromCountry: "IN",
          toCountry: input.buyerCountry,
          weightG: bundleWeightG,
          declaredValueInrMinor: bundleDeclaredInrMinor,
        });
      } catch {
        // fall back to mock via the pure module
      }
    }
    const result = calculateBundleLandedCost({
      sellerId: group.sellerId,
      buyerCountry: input.buyerCountry,
      buyerCurrency: input.buyerCurrency,
      fx,
      lines: group.lines.map((l) => ({
        key: l.key,
        productId: l.productId,
        variantId: l.variantId,
        qty: l.qty,
        unitPriceInrMinor: l.unitPriceInrMinor,
        weightG: l.weightG ?? 0,
        hsCode: l.hsCode,
      })),
      shippingQuoteOverride,
    });

    if (result.ok) {
      subtotalMinor += result.bundle.subtotalMinor;
      shippingMinor += result.bundle.shippingMinor;
      dutyMinor += result.bundle.dutyMinor;
      taxMinor += result.bundle.taxMinor;
      totalMinor += result.bundle.totalMinor;
      if (!result.bundle.ddp) allDdp = false;
      const perLineMap = new Map(result.bundle.perLine.map((p) => [p.key, p]));
      const lineViews: CartLineView[] = group.lines.map((l) => {
        const linePrice = perLineMap.get(l.key);
        return {
          key: l.key,
          productId: l.productId,
          variantId: l.variantId,
          qty: l.qty,
          titleEn: l.titleEn,
          slug: l.slug,
          unitPriceInrMinor: l.unitPriceInrMinor,
          weightG: l.weightG,
          hsCode: l.hsCode,
          primaryPhotoUrl: l.primaryPhotoUrl,
          sellerId: group.sellerId,
          sellerName: group.sellerName,
          variantLabel: l.variantLabel,
          subtotalMinor: linePrice?.subtotalMinor ?? 0,
          dutyMinor: linePrice?.dutyMinor ?? 0,
        };
      });
      bundles.push({
        sellerId: group.sellerId,
        sellerName: group.sellerName,
        lines: lineViews,
        cost: result.bundle,
        miss: null,
      });
    } else {
      allDdp = false;
      const lineViews: CartLineView[] = group.lines.map((l) => ({
        key: l.key,
        productId: l.productId,
        variantId: l.variantId,
        qty: l.qty,
        titleEn: l.titleEn,
        slug: l.slug,
        unitPriceInrMinor: l.unitPriceInrMinor,
        weightG: l.weightG,
        hsCode: l.hsCode,
        primaryPhotoUrl: l.primaryPhotoUrl,
        sellerId: group.sellerId,
        sellerName: group.sellerName,
        variantLabel: l.variantLabel,
        subtotalMinor: 0,
        dutyMinor: 0,
      }));
      bundles.push({
        sellerId: group.sellerId,
        sellerName: group.sellerName,
        lines: lineViews,
        cost: null,
        miss: result.miss,
      });
    }
  }

  return {
    bundles,
    subtotalMinor,
    shippingMinor,
    dutyMinor,
    taxMinor,
    totalMinor,
    currency: input.buyerCurrency,
    allDdp: bundles.length > 0 ? allDdp : true,
    stale,
  };
}

function lineKey(l: { productId: string; variantId?: string }): string {
  return `${l.productId}:${l.variantId ?? ""}`;
}

function emptyView(currency: Currency): CartView {
  return {
    bundles: [],
    subtotalMinor: 0,
    shippingMinor: 0,
    dutyMinor: 0,
    taxMinor: 0,
    totalMinor: 0,
    currency,
    allDdp: true,
    stale: [],
  };
}
