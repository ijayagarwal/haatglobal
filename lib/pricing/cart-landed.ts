/**
 * Per-seller bundle landed-cost calculator — pure.
 *
 * The single-item `calculateLandedCostPure` (lib/pricing/landed-cost-pure.ts)
 * assumes a one-line shipment. A multi-seller cart pays *one* shipping
 * quote per seller (lines from the same seller ride together) and
 * computes destination VAT/GST on the *bundle's* landed value, not per
 * line. This module does that aggregation honestly, reusing the same mock
 * logistics + duty primitives so the numbers reconcile.
 *
 * Why a separate module rather than a flag on the single-item calc:
 * the inputs are genuinely different (multiple HS codes, summed weight,
 * de-minimis applied at the bundle level) and the output shape needs
 * per-line breakdown plus a bundle summary. Keeping it separate keeps
 * each call site small and obvious.
 *
 * Provider note: this leans on `MOCK_DUTY_PROFILES` + `US_DE_MINIMIS_INR_MINOR`
 * directly — when the real Zonos / EasyShip swap lands (P4) the same
 * bundle math will need a `BulkDutyProvider.quote(bundle)` interface
 * instead. Tracked in BACKLOG.
 */

import { convertInrMinor } from "@/lib/fx/rates";
import type { Currency, FxRateSnapshot } from "@/lib/fx/types";
import { MOCK_DUTY_PROFILES, US_DE_MINIMIS_INR_MINOR } from "@/lib/integrations/duty/mock";
import { quoteMockRate } from "@/lib/integrations/logistics/mock";
import type { LogisticsRateResult } from "@/lib/integrations/logistics/types";

export type CartBundleLine = {
  /** Unique line key — usually `${productId}:${variantId ?? ""}`. */
  key: string;
  productId: string;
  variantId?: string;
  qty: number;
  unitPriceInrMinor: number; // base + variant delta, per unit
  weightG: number; // per unit
  hsCode: string | null;
};

export type CartBundleInput = {
  sellerId: string;
  lines: CartBundleLine[];
  buyerCountry: string;
  buyerCurrency: Currency;
  fx: FxRateSnapshot;
  /**
   * Pre-fetched shipping quote for the whole bundle. The server-only
   * `loadCartView` adapter calls the active LogisticsProvider (Xindus,
   * mock, …) once per bundle + passes the result in. Omitted → the
   * function falls back to the sync mock matrix so unit tests stay
   * deterministic.
   */
  shippingQuoteOverride?: LogisticsRateResult;
};

export type CartBundleLineCost = {
  key: string;
  subtotalMinor: number; // converted to buyer currency
  /** Line's contribution to import duty (own HS rate × own subtotal). */
  dutyMinor: number;
};

export type CartBundleCost = {
  sellerId: string;
  perLine: CartBundleLineCost[];
  subtotalMinor: number;
  shippingMinor: number;
  dutyMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: Currency;
  ddp: boolean;
  etaBusinessDays: [number, number];
  notes: string[];
  /**
   * The same figures in INR paise, BEFORE conversion to the buyer's
   * currency. Settlement is in INR, so the order snapshots these exact
   * amounts rather than re-converting the buyer-currency ones (which would
   * drift by the FX round-trip).
   */
  inr: {
    subtotalMinor: number;
    shippingMinor: number;
    dutyMinor: number;
    taxMinor: number;
    totalMinor: number;
  };
};

export type CartBundleMiss = {
  reason:
    | "missing_weight"
    | "missing_hs_code"
    | "unsupported_destination"
    | "weight_exceeds_max"
    | "fx_unavailable"
    | "empty";
  message: string;
};

export type CartBundleResult =
  | { ok: true; bundle: CartBundleCost }
  | { ok: false; sellerId: string; miss: CartBundleMiss };

export function calculateBundleLandedCost(input: CartBundleInput): CartBundleResult {
  if (input.lines.length === 0) {
    return miss(input.sellerId, "empty", "No lines in this bundle.");
  }

  // --- INR-minor sums + per-line duty ---
  let bundleSubtotalInrMinor = 0;
  let bundleWeightG = 0;
  const perLineInr: Array<{ key: string; subtotalInrMinor: number; dutyInrMinor: number }> = [];

  const profile = MOCK_DUTY_PROFILES[input.buyerCountry];
  // No profile = unsupported destination for landed cost. We still let the
  // shipping calc decide on its own (it might support more countries) but
  // for the bundle's duty/tax we surface "we can't quote" honestly.

  for (const line of input.lines) {
    if (line.weightG <= 0) return miss(input.sellerId, "missing_weight", "Weight isn't on file.");
    if (!line.hsCode) return miss(input.sellerId, "missing_hs_code", "Customs code isn't on file.");

    const subtotalInrMinor = line.unitPriceInrMinor * line.qty;
    bundleSubtotalInrMinor += subtotalInrMinor;
    bundleWeightG += line.weightG * line.qty;

    const dutyInrMinor = profile
      ? Math.round(subtotalInrMinor * dutyRateFor(profile, line.hsCode))
      : 0;
    perLineInr.push({ key: line.key, subtotalInrMinor, dutyInrMinor });
  }

  // --- One shipping quote for the whole bundle ---
  const shippingResult =
    input.shippingQuoteOverride ??
    quoteMockRate({
      fromCountry: "IN",
      toCountry: input.buyerCountry,
      weightG: bundleWeightG,
      declaredValueInrMinor: bundleSubtotalInrMinor,
    });
  if (!shippingResult.ok) {
    if (shippingResult.miss.reason === "unsupported_country") {
      return miss(input.sellerId, "unsupported_destination", shippingResult.miss.message);
    }
    if (shippingResult.miss.reason === "weight_exceeds_max") {
      return miss(input.sellerId, "weight_exceeds_max", shippingResult.miss.message);
    }
    return miss(input.sellerId, "unsupported_destination", shippingResult.miss.message);
  }
  const bundleShippingInrMinor = shippingResult.rate.amountInrMinor;

  // --- Duty / VAT for the bundle ---
  let bundleDutyInrMinor = perLineInr.reduce((s, l) => s + l.dutyInrMinor, 0);
  let bundleTaxInrMinor = 0;
  let ddp = false;
  const notes: string[] = [];

  if (profile) {
    ddp = profile.ddpSupported;
    // US de-minimis applies at the bundle level — sum of items not unit.
    if (input.buyerCountry === "US" && bundleSubtotalInrMinor < US_DE_MINIMIS_INR_MINOR) {
      bundleDutyInrMinor = 0;
      bundleTaxInrMinor = 0;
      notes.push("Under US de-minimis ($800) — no import duty or federal tax.");
    } else {
      // VAT is computed on (items + shipping + duty), single rate per dest.
      const vatableInrMinor = bundleSubtotalInrMinor + bundleShippingInrMinor + bundleDutyInrMinor;
      bundleTaxInrMinor = Math.round(vatableInrMinor * profile.vatRate);
      if (bundleDutyInrMinor > 0) {
        notes.push(`Bundled import duty across ${perLineInr.length} line(s).`);
      }
      if (profile.vatRate > 0) {
        notes.push(`${formatRate(profile.vatRate)} ${input.buyerCountry} VAT/GST.`);
      }
      if (profile.notes) notes.push(...profile.notes);
    }
  } else {
    // No profile → no DDP promise; the buyer will owe duties at delivery.
    notes.push(
      `We can't quote landed cost for ${input.buyerCountry} yet — duties + taxes may apply at delivery.`,
    );
  }

  // --- FX → buyer currency (single conversion per line/value) ---
  if (
    input.buyerCurrency !== "INR" &&
    input.fx.ratesPerInrMinor[input.buyerCurrency] === undefined
  ) {
    return miss(input.sellerId, "fx_unavailable", `No FX rate for ${input.buyerCurrency}.`);
  }

  const totalInrMinor =
    bundleSubtotalInrMinor + bundleShippingInrMinor + bundleDutyInrMinor + bundleTaxInrMinor;

  const perLine: CartBundleLineCost[] = perLineInr.map((l) => ({
    key: l.key,
    subtotalMinor: convertInrMinor(l.subtotalInrMinor, input.buyerCurrency, input.fx),
    dutyMinor: convertInrMinor(l.dutyInrMinor, input.buyerCurrency, input.fx),
  }));

  return {
    ok: true,
    bundle: {
      sellerId: input.sellerId,
      perLine,
      subtotalMinor: convertInrMinor(bundleSubtotalInrMinor, input.buyerCurrency, input.fx),
      shippingMinor: convertInrMinor(bundleShippingInrMinor, input.buyerCurrency, input.fx),
      dutyMinor: convertInrMinor(bundleDutyInrMinor, input.buyerCurrency, input.fx),
      taxMinor: convertInrMinor(bundleTaxInrMinor, input.buyerCurrency, input.fx),
      // One conversion of the integer INR sum so the displayed total
      // matches the sum of converted parts to within ±1 minor unit.
      totalMinor: convertInrMinor(totalInrMinor, input.buyerCurrency, input.fx),
      currency: input.buyerCurrency,
      ddp,
      etaBusinessDays: shippingResult.rate.etaBusinessDays,
      notes,
      inr: {
        subtotalMinor: bundleSubtotalInrMinor,
        shippingMinor: bundleShippingInrMinor,
        dutyMinor: bundleDutyInrMinor,
        taxMinor: bundleTaxInrMinor,
        totalMinor: totalInrMinor,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Profile = (typeof MOCK_DUTY_PROFILES)[keyof typeof MOCK_DUTY_PROFILES];

function dutyRateFor(profile: Profile, hsCode: string | null): number {
  const prefix = hsPrefix4(hsCode);
  if (prefix && profile.hsDuty[prefix] !== undefined) return profile.hsDuty[prefix];
  return profile.defaultDuty;
}

function hsPrefix4(hs: string | null): string | null {
  if (!hs) return null;
  const cleaned = hs.replace(/[^0-9]/g, "");
  return cleaned.length >= 4 ? cleaned.slice(0, 4) : null;
}

function formatRate(r: number): string {
  const pct = r * 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

function miss(
  sellerId: string,
  reason: CartBundleMiss["reason"],
  message: string,
): { ok: false; sellerId: string; miss: CartBundleMiss } {
  return { ok: false, sellerId, miss: { reason, message } };
}
