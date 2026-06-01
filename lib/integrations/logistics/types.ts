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

// ---------------------------------------------------------------------------
// Shipment lifecycle (P4.C032). The seller order fulfillment flow
// (P4.C041-045) calls these once "Mark packed" fires; the buyer's
// tracking surface (P4.C046-050) consumes the events `track` returns.
// ---------------------------------------------------------------------------

export type BookShipmentInput = {
  orderId: string;
  /** Per-bundle ship-from address — seller's pickup location. */
  pickupPincode: string;
  pickupCity: string;
  /** Buyer-side destination snapshot taken at order time. */
  toCountry: string;
  toCity: string;
  toPostalCode: string;
  toFullName: string;
  weightG: number;
  declaredValueInrMinor: number;
  /** Single HS code per shipment — multi-item bundles roll up to the
   *  most restrictive line's code (handled upstream). */
  hsCode: string;
};

export type CarrierName = "mock" | "xindus" | "dhl" | "fedex" | "indiapost";

/**
 * Provider name on the LogisticsProvider seam. Wider than CarrierName
 * because the multi-carrier router is also a LogisticsProvider but isn't
 * itself a real carrier — every rate/book result still comes back stamped
 * with one of the concrete CarrierName values.
 */
export type ProviderName = CarrierName | "multi";

export type BookShipmentResult =
  | {
      ok: true;
      /** Provider's shipment id; persisted on shipments.providerShipmentId. */
      providerShipmentId: string;
      /** Air-waybill / tracking number the carrier issues. */
      awb: string;
      /** Direct URL to the carrier's shipping label PDF. */
      labelUrl: string;
      carrier: CarrierName;
    }
  | {
      ok: false;
      reason: "invalid_input" | "unserviceable" | "provider_error";
      message: string;
    };

export type LabelResult =
  | { ok: true; labelUrl: string }
  | { ok: false; reason: "not_found" | "expired" | "provider_error"; message: string };

export type TrackingEvent = {
  /** ISO8601 timestamp from the carrier. */
  at: string;
  /** Carrier's status string — varies per provider; the route handler
   *  maps to our canonical shipment_status enum before persisting. */
  status: string;
  /** Free-form description from the carrier scan event. */
  note?: string;
  location?: string;
};

export type TrackResult =
  | { ok: true; events: TrackingEvent[] }
  | { ok: false; reason: "not_found" | "provider_error"; message: string };

export interface LogisticsProvider {
  readonly name: ProviderName;
  /** Single-rate quote for a single shipment. */
  getRate(input: LogisticsRateInput): Promise<LogisticsRateResult>;
  /** Book the actual shipment with the carrier. */
  bookShipment(input: BookShipmentInput): Promise<BookShipmentResult>;
  /** Refetch the label URL — used when the original expired or the
   *  seller needs a fresh copy. */
  getLabel(providerShipmentId: string): Promise<LabelResult>;
  /** Pull the latest tracking events. The route handler maps to the
   *  haat-canonical shipment_status enum. */
  track(awb: string): Promise<TrackResult>;
  /** Currencies the provider returns rates against. (Reference; not used yet.) */
  readonly supportedQuoteCurrencies: readonly Currency[];
}
