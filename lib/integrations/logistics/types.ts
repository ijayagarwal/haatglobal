import type { Currency } from "@/lib/fx/types";

/**
 * Logistics provider seam (Build Spec §8.2 / §15).
 *
 * One-call surface for the buyer-facing landed cost. Phase 4 adds
 * `bookShipment`, `getLabel`, `track` — the rate path is what we need now.
 *
 * Real swap targets:
 *   • Xindus (sandbox first, P4.C031-035)
 *   • DHL Express MyDHL API
 *   • FedEx Ship Manager
 *   • India Post / Pickrr aggregator
 * Each implementation files behind the same interface. The router that
 * picks "cheapest valid carrier" lives in `lib/integrations/logistics/router.ts`
 * (P4.C033) and isn't this stretch's concern.
 *
 * Rates are returned in INR MINOR units. We do the currency conversion at
 * the landed-cost orchestrator so a single rate sheet feeds every buyer
 * currency without each provider re-implementing FX.
 */

export type LogisticsRateInput = {
  fromCountry: "IN"; // every haat shipment originates in India at MVP
  toCountry: string; // ISO-3166 alpha-2; provider may refuse unsupported
  weightG: number; // package weight in grams
  declaredValueInrMinor: number; // declared value for the carrier; drives insurance
};

export type LogisticsRate = {
  amountInrMinor: number;
  /** Inclusive ETA window in business days, e.g. [4, 9]. */
  etaBusinessDays: [number, number];
  carrier: "mock" | "xindus" | "dhl" | "fedex" | "indiapost";
  /** What we'd send to the seller's bill of lading. */
  serviceLevel: "standard" | "express";
};

export type LogisticsRateMiss = {
  reason: "unsupported_country" | "weight_exceeds_max" | "provider_error";
  message: string;
};

export type LogisticsRateResult =
  | { ok: true; rate: LogisticsRate }
  | { ok: false; miss: LogisticsRateMiss };

export interface LogisticsProvider {
  /** Single-rate quote for a single shipment. */
  getRate(input: LogisticsRateInput): Promise<LogisticsRateResult>;
  /** Currencies the provider returns rates against. (Reference; not used yet.) */
  readonly supportedQuoteCurrencies: readonly Currency[];
}
