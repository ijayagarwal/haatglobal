import "server-only";

/**
 * Landed-cost calculator — the wedge feature (Build Spec §8.2).
 *
 * Input: `(productId, variantId?, qty, buyerCountry, buyerCurrency)`.
 * Output: a fully broken-down receipt — subtotal, shipping, duty, tax,
 * total — all in MINOR units of the buyer's currency, plus a DDP flag,
 * an ETA window, and human notes for the breakdown drawer.
 *
 * The "no surprises" promise is the brand spine. The buyer who lands on
 * /products/[slug] sees one number that is the total they'll pay, and a
 * chevron that expands the four lines under it. Anything that breaks
 * that promise (missing FX rate, missing weight, missing HS code,
 * unsupported destination) is a `LandedCostMiss` with a typed reason
 * the UI uses to fall back to a "duties may apply at delivery" pill.
 *
 * Cache: caller can wrap in next/cache or BullMQ later (Build Spec §8.2
 * calls for 1h TTL keyed on (productId, country, qty)). This module is
 * pure of side effects beyond the DB read for product + variants.
 *
 * Math lives in `landed-cost-pure.ts` so unit tests cover it without the
 * DB stack; this file is the thin server-only adapter that loads from
 * Drizzle + the FX provider before delegating.
 */

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { products, productVariants } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { getFxProvider } from "@/lib/fx";
import type { Currency } from "@/lib/fx/types";
import { getLogisticsProvider } from "@/lib/integrations/logistics";
import type { LogisticsRateResult } from "@/lib/integrations/logistics/types";
import {
  calculateLandedCostPure,
  type LandedCostMiss,
  type LandedCostResult,
} from "./landed-cost-pure";

export type LandedCostInput = {
  productId: string;
  variantId?: string;
  qty: number;
  buyerCountry: string;
  buyerCurrency: Currency;
};

export async function calculateLandedCost(input: LandedCostInput): Promise<LandedCostResult> {
  const [product] = await db
    .select({
      id: products.id,
      status: products.status,
      basePriceInr: products.basePriceInr,
      weightG: products.weightG,
      hsCode: products.hsCode,
    })
    .from(products)
    .where(eq(products.id, input.productId))
    .limit(1);
  if (!product) {
    return missOf("product_not_found", "We can't find that piece.");
  }

  const variants = await db
    .select({
      id: productVariants.id,
      priceDeltaInr: productVariants.priceDeltaInr,
      available: productVariants.available,
      stock: productVariants.stock,
    })
    .from(productVariants)
    .where(eq(productVariants.productId, input.productId));

  const fx = await getFxProvider().getRates();

  // Pre-fetch the shipping quote via the active LogisticsProvider so
  // Xindus / future real carriers flow through. Async happens here so
  // the pure module stays sync + test-cheap. If the provider errors,
  // we leave shippingQuoteOverride undefined and the pure module falls
  // back to the mock matrix — the buyer's surface stays honest.
  let shippingQuoteOverride: LogisticsRateResult | undefined;
  if (product.weightG && product.weightG > 0) {
    try {
      shippingQuoteOverride = await getLogisticsProvider().getRate({
        fromCountry: "IN",
        toCountry: input.buyerCountry,
        weightG: product.weightG * input.qty,
        // Declared value drives carrier insurance — exact precision
        // doesn't matter so we use base × qty (the pure module's
        // variant-aware subtotal lands one step later).
        declaredValueInrMinor: (product.basePriceInr ?? 0) * input.qty,
      });
    } catch {
      // Network blip → fall through to the pure module's sync mock.
    }
  }

  return calculateLandedCostPure({
    product,
    variants,
    variantId: input.variantId,
    qty: input.qty,
    buyerCountry: input.buyerCountry,
    buyerCurrency: input.buyerCurrency,
    fx,
    shippingQuoteOverride,
    fxBufferBps: env.FX_BUFFER_BPS,
  });
}

function missOf(
  reason: LandedCostMiss["reason"],
  message: string,
): { ok: false; miss: LandedCostMiss } {
  return { ok: false, miss: { reason, message } };
}

export type {
  LandedCost,
  LandedCostLine,
  LandedCostMiss,
  LandedCostResult,
} from "./landed-cost-pure";
