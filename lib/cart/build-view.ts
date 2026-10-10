import "server-only";

/**
 * buildCartView — the server side of every cart surface (/cart, /checkout,
 * the payment actions, createOrder). Server-only.
 *
 * Cart state lives client-side (Zustand + localStorage in lib/cart/store.ts)
 * so anonymous buyers can shop without friction. Callers send the full line
 * set and get back a hydrated, per-seller-bundled, landed-cost-priced view.
 *
 * Returns two things:
 *   • `view`         — safe to send to the browser (lib/cart/server-view.ts
 *                      does exactly that).
 *   • `privateLines` — per line: haat's list price and any reseller margin
 *                      folded into the line's price. Server code only
 *                      (createOrder settles from it); a buyer never sees a
 *                      reseller's margin.
 *
 * Stale lines (unpublished, out of stock, gone, wholesale-only) come back in
 * `view.stale` for the client to remove + explain.
 *
 * Variants: a line's `variantId` is honoured if the product still has
 * matching variants; if the product no longer has variants we charge the
 * base price and clear the variantId. If it has variants but the requested
 * one is missing or out of stock, the line is marked stale.
 */

import { eq, inArray } from "drizzle-orm";
import { loadResaleLines, type ResaleLineInfo } from "@/lib/ambassadors/queries";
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

export type PrivateCartLine = {
  /** haat list price per unit (seller price + margin), before any resale margin. */
  listUnitInrMinor: number;
  /** Reseller's margin per unit included in the line's unit price (0 if none). */
  resaleMarginUnitInrMinor: number;
  resale: ResaleLineInfo | null;
};

export function cartLineKey(l: { productId: string; variantId?: string }): string {
  return `${l.productId}:${l.variantId ?? ""}`;
}

export async function buildCartView(input: {
  lines: CartLineInput[];
  buyerCountry: string;
  buyerCurrency: Currency;
}): Promise<{ view: CartView; privateLines: Map<string, PrivateCartLine> }> {
  const privateLines = new Map<string, PrivateCartLine>();
  const cleaned = input.lines
    .filter((l) => Number.isInteger(l.qty) && l.qty > 0 && l.qty < 100)
    .slice(0, MAX_LINES);
  if (cleaned.length === 0) {
    return { view: emptyView(input.buyerCurrency), privateLines };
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
        bulkOnly: products.bulkOnly,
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
        isPrimary: productMedia.isPrimary,
        position: productMedia.position,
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
  // Primary photo first, then lowest position — not "whichever row the
  // database returned first", which could show a back-of-label shot.
  const photoByProduct = new Map<string, string>();
  const sortedMedia = [...mediaRows].sort(
    (a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.position - b.position,
  );
  for (const m of sortedMedia) {
    if (!photoByProduct.has(m.productId)) {
      photoByProduct.set(m.productId, m.url ?? productPhotoPublicUrl(m.storagePath));
    }
  }

  // --- Walk lines, mark stale, price, group by seller. ---
  const stale: CartView["stale"] = [];
  type GroupLine = {
    key: string;
    productId: string;
    variantId?: string;
    qty: number;
    titleEn: string;
    slug: string;
    listUnitInrMinor: number;
    resaleLinkId?: string;
    weightG: number | null;
    hsCode: string | null;
    primaryPhotoUrl: string | null;
    variantLabel: string | null;
  };
  const accepted: Array<{ sellerId: string; sellerName: string; line: GroupLine }> = [];

  for (const l of cleaned) {
    const key = cartLineKey(l);
    const product = productById.get(l.productId);
    if (!product) {
      stale.push({ key, reason: "not_found", title: "Item" });
      continue;
    }
    if (product.status !== "published") {
      stale.push({ key, reason: "unpublished", title: product.titleEn });
      continue;
    }
    // Wholesale-only pieces sell through a bulk quote, never a retail cart.
    // addToCart already refuses them; this is the backstop for a crafted or
    // stale client, since checkout prices from here.
    if (product.bulkOnly) {
      stale.push({ key, reason: "wholesale_only", title: product.titleEn });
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
      if (!v?.available || v.stock < l.qty) {
        stale.push({ key, reason: "out_of_stock", title: product.titleEn });
        continue;
      }
      variantPriceDelta = v.priceDeltaInr ?? 0;
      variantLabel = v.label;
      variantIdOut = v.id;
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

    accepted.push({
      sellerId: product.sellerId,
      sellerName: sellerDisplayName({
        businessName: product.sellerBusinessName,
        personalName: product.sellerName,
      }),
      line: {
        key,
        productId: l.productId,
        variantId: variantIdOut,
        qty: l.qty,
        titleEn: product.titleEn,
        slug: product.slug ?? "",
        listUnitInrMinor: (product.basePriceInr ?? 0) + variantPriceDelta,
        resaleLinkId: l.resaleLinkId,
        weightG: product.weightG,
        hsCode: product.hsCode,
        primaryPhotoUrl: photoByProduct.get(product.id) ?? null,
        variantLabel,
      },
    });
  }

  // --- Resale pricing: a valid link adds the reseller's margin. ---
  const resaleByLink = await loadResaleLines(
    accepted.map((a) => ({
      productId: a.line.productId,
      resaleLinkId: a.line.resaleLinkId,
      listUnitInrMinor: a.line.listUnitInrMinor,
    })),
  );

  const sellerGroups = new Map<
    string,
    {
      sellerId: string;
      sellerName: string;
      lines: Array<GroupLine & { unitPriceInrMinor: number; resellerName: string | null }>;
    }
  >();
  for (const a of accepted) {
    const resale = a.line.resaleLinkId ? (resaleByLink.get(a.line.resaleLinkId) ?? null) : null;
    const margin = resale?.marginUnitInrMinor ?? 0;
    privateLines.set(a.line.key, {
      listUnitInrMinor: a.line.listUnitInrMinor,
      resaleMarginUnitInrMinor: margin,
      resale,
    });
    const group = sellerGroups.get(a.sellerId) ?? {
      sellerId: a.sellerId,
      sellerName: a.sellerName,
      lines: [],
    };
    group.lines.push({
      ...a.line,
      resaleLinkId: resale ? resale.linkId : undefined,
      unitPriceInrMinor: a.line.listUnitInrMinor + margin,
      resellerName: resale?.ambassadorName ?? null,
    });
    sellerGroups.set(a.sellerId, group);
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
    // Per-bundle pre-fetched shipping quote so a real carrier (or the admin
    // rate card) flows through. Computed against the bundle's total weight
    // + declared value. If the provider errors, calculateBundleLandedCost
    // falls back to the default rate card.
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
        // fall back to the defaults via the pure module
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

    const perLineMap = result.ok ? new Map(result.bundle.perLine.map((p) => [p.key, p])) : null;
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
      resaleLinkId: l.resaleLinkId,
      resellerName: l.resellerName,
      subtotalMinor: perLineMap?.get(l.key)?.subtotalMinor ?? 0,
      dutyMinor: perLineMap?.get(l.key)?.dutyMinor ?? 0,
    }));

    if (result.ok) {
      subtotalMinor += result.bundle.subtotalMinor;
      shippingMinor += result.bundle.shippingMinor;
      dutyMinor += result.bundle.dutyMinor;
      taxMinor += result.bundle.taxMinor;
      totalMinor += result.bundle.totalMinor;
      if (!result.bundle.ddp) allDdp = false;
      bundles.push({
        sellerId: group.sellerId,
        sellerName: group.sellerName,
        lines: lineViews,
        cost: result.bundle,
        miss: null,
      });
    } else {
      allDdp = false;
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
    view: {
      bundles,
      subtotalMinor,
      shippingMinor,
      dutyMinor,
      taxMinor,
      totalMinor,
      currency: input.buyerCurrency,
      allDdp: bundles.length > 0 ? allDdp : true,
      stale,
    },
    privateLines,
  };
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
