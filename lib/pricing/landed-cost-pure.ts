/**
 * Pure landed-cost calculator — no DB, no `server-only` import.
 *
 * Caller has already loaded the product, variants, and FX snapshot. This
 * module orchestrates the math against the mock logistics + duty providers
 * (both already synchronous) and returns the same `LandedCostResult` shape
 * the server-fetching variant in `landed-cost.ts` returns.
 *
 * Split out so:
 *   • unit tests cover the math without spinning up the DB stack.
 *   • the product page (which already loads product + variants) can reuse
 *     the result without a second round-trip.
 */

import { convertInrMinor } from "@/lib/fx/rates";
import type { Currency, FxRateSnapshot } from "@/lib/fx/types";
import { quoteMockDuty } from "@/lib/integrations/duty/mock";
import { quoteMockRate } from "@/lib/integrations/logistics/mock";
import type { LogisticsRateResult } from "@/lib/integrations/logistics/types";
import { applyFxBuffer } from "./fx-buffer";

export type LandedCostLine = {
  label: string;
  amountMinor: number;
};

export type LandedCost = {
  subtotalMinor: number;
  shippingMinor: number;
  dutyMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: Currency;
  ddp: boolean;
  etaBusinessDays: [number, number];
  breakdown: LandedCostLine[];
  notes: string[];
  fxRefreshedAt: string;
};

export type LandedCostMiss = {
  reason:
    | "product_not_found"
    | "product_unavailable"
    | "variant_required"
    | "variant_not_found"
    | "variant_unavailable"
    | "missing_weight"
    | "missing_hs_code"
    | "unsupported_destination"
    | "fx_unavailable"
    | "invalid_input";
  message: string;
};

export type LandedCostResult =
  | { ok: true; quote: LandedCost }
  | { ok: false; miss: LandedCostMiss };

export type LandedCostPureInput = {
  product: {
    id: string;
    status: string;
    basePriceInr: number | null;
    weightG: number | null;
    hsCode: string | null;
  };
  variants: Array<{
    id: string;
    priceDeltaInr: number | null;
    available: boolean;
    stock: number;
  }>;
  variantId?: string;
  qty: number;
  buyerCountry: string;
  buyerCurrency: Currency;
  fx: FxRateSnapshot;
  /**
   * Pre-fetched shipping quote. When supplied, the pure module uses
   * it instead of `quoteMockRate`. The server-only `calculateLandedCost`
   * adapter (lib/pricing/landed-cost.ts) pre-fetches via the active
   * LogisticsProvider so Xindus (or any future real carrier) flows
   * through. When omitted, the pure module falls back to the
   * sync mock matrix — keeps unit tests + dev flows working.
   */
  shippingQuoteOverride?: LogisticsRateResult;
  /**
   * FX arbitrage buffer in basis points (P4.C068). Applied to the
   * total after FX conversion. Defaults to FX_BUFFER_DEFAULT_BPS;
   * the server-only adapter reads env.FX_BUFFER_BPS to thread the
   * deploy-configured value through. Passing 0 disables the buffer
   * (tests use this).
   */
  fxBufferBps?: number;
};

export function calculateLandedCostPure(input: LandedCostPureInput): LandedCostResult {
  if (input.qty <= 0 || !Number.isInteger(input.qty) || input.qty > 99) {
    return missOf("invalid_input", "Quantity must be a whole number between 1 and 99.");
  }
  if (input.product.status !== "published")
    return missOf("product_unavailable", "This piece is no longer available.");
  if (!input.product.weightG || input.product.weightG <= 0)
    return missOf(
      "missing_weight",
      "Weight isn't on file yet — landed cost will appear once the seller adds it.",
    );

  let delta = 0;
  if (input.variants.length > 0) {
    if (!input.variantId)
      return missOf("variant_required", "Pick a variant to see the landed price.");
    const v = input.variants.find((x) => x.id === input.variantId);
    if (!v) return missOf("variant_not_found", "That variant is no longer listed.");
    if (!v.available || v.stock < input.qty)
      return missOf("variant_unavailable", "That variant is out of stock.");
    delta = v.priceDeltaInr ?? 0;
  } else if (input.variantId) {
    return missOf("variant_not_found", "That variant is no longer listed.");
  }

  const unitInrMinor = (input.product.basePriceInr ?? 0) + delta;
  const subtotalInrMinor = unitInrMinor * input.qty;
  if (subtotalInrMinor <= 0) return missOf("invalid_input", "Subtotal must be positive.");

  const totalWeightG = input.product.weightG * input.qty;
  const shipping =
    input.shippingQuoteOverride ??
    quoteMockRate({
      fromCountry: "IN",
      toCountry: input.buyerCountry,
      weightG: totalWeightG,
      declaredValueInrMinor: subtotalInrMinor,
    });
  if (!shipping.ok) {
    if (shipping.miss.reason === "unsupported_country")
      return missOf("unsupported_destination", shipping.miss.message);
    return missOf("invalid_input", shipping.miss.message);
  }
  if (!input.product.hsCode)
    return missOf(
      "missing_hs_code",
      "Customs code isn't on file yet — landed cost will appear once the seller adds it.",
    );

  const dutyQuote = quoteMockDuty({
    toCountry: input.buyerCountry,
    hsCode: input.product.hsCode,
    declaredValueInrMinor: subtotalInrMinor,
    shippingInrMinor: shipping.rate.amountInrMinor,
  });

  if (
    input.buyerCurrency !== "INR" &&
    input.fx.ratesPerInrMinor[input.buyerCurrency] === undefined
  ) {
    return missOf("fx_unavailable", `No FX rate for ${input.buyerCurrency} yet.`);
  }

  const totalInrMinor =
    subtotalInrMinor +
    shipping.rate.amountInrMinor +
    dutyQuote.dutyInrMinor +
    dutyQuote.taxInrMinor;

  const subtotalMinor = convertInrMinor(subtotalInrMinor, input.buyerCurrency, input.fx);
  const shippingMinor = convertInrMinor(
    shipping.rate.amountInrMinor,
    input.buyerCurrency,
    input.fx,
  );
  const dutyMinor = convertInrMinor(dutyQuote.dutyInrMinor, input.buyerCurrency, input.fx);
  const taxMinor = convertInrMinor(dutyQuote.taxInrMinor, input.buyerCurrency, input.fx);
  // Convert total once from the integer INR sum so it equals the sum of
  // the converted parts to within ±1 minor unit (cumulative rounding).
  // Then apply the FX buffer (P4.C068, ≤500bps capped) — buyer
  // never sees a separate line; same convention as Wise/Stripe/Razorpay
  // baking spread into displayed rates.
  //
  // Default 0 (opt-in) so pure-module tests stay deterministic; the
  // server adapter passes env.FX_BUFFER_BPS (default 200bps).
  const totalBeforeBuffer = convertInrMinor(totalInrMinor, input.buyerCurrency, input.fx);
  const totalMinor = applyFxBuffer(totalBeforeBuffer, input.fxBufferBps ?? 0);

  const breakdown: LandedCostLine[] = [
    { label: input.qty === 1 ? "Item" : `${input.qty} × Item`, amountMinor: subtotalMinor },
    { label: "Shipping", amountMinor: shippingMinor },
  ];
  if (dutyMinor > 0) breakdown.push({ label: "Import duty", amountMinor: dutyMinor });
  if (taxMinor > 0) breakdown.push({ label: "Destination tax", amountMinor: taxMinor });

  return {
    ok: true,
    quote: {
      subtotalMinor,
      shippingMinor,
      dutyMinor,
      taxMinor,
      totalMinor,
      currency: input.buyerCurrency,
      ddp: dutyQuote.ddp,
      etaBusinessDays: shipping.rate.etaBusinessDays,
      breakdown,
      notes: dutyQuote.notes,
      fxRefreshedAt: input.fx.refreshedAt,
    },
  };
}

function missOf(
  reason: LandedCostMiss["reason"],
  message: string,
): { ok: false; miss: LandedCostMiss } {
  return { ok: false, miss: { reason, message } };
}
