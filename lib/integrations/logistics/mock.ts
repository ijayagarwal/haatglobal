/**
 * MockLogisticsProvider — Build Spec §8.2 / §15 stand-in for Xindus / DHL.
 *
 * Country × weight matrix returning rate (INR minor) + ETA window. Numbers
 * are calibrated to the spec's reference ("India→USA ~$12 for 500g") and
 * pegged to the mock FX sheet so the buyer-facing landed cost feels
 * realistic in dev.
 *
 * The matrix is deliberately small (8 destinations matching SHIP_TO_COUNTRIES
 * in lib/buyer/search-query.ts). Adding a country = one entry. The real
 * Xindus impl swaps in here without UI changes — same input, same output.
 *
 * Max weight: 30 kg per shipment (DHL Express ceiling). Above this the
 * mock returns weight_exceeds_max so the buyer surface degrades to "this
 * doesn't ship internationally" rather than computing a fantasy rate.
 */

import { randomUUID } from "node:crypto";
import type {
  BookShipmentInput,
  BookShipmentResult,
  LabelResult,
  LogisticsProvider,
  LogisticsRateInput,
  LogisticsRateResult,
  TrackResult,
} from "./types";

const MAX_WEIGHT_G = 30_000;

/** Per-destination tariff. baseInr covers the first 500g; per500g for the rest. */
type Tariff = {
  baseInr: number; // rupees, not paise
  per500gInr: number;
  etaBusinessDays: [number, number];
};

const TARIFFS: Record<string, Tariff> = {
  US: { baseInr: 1000, per500gInr: 670, etaBusinessDays: [5, 9] },
  GB: { baseInr: 1050, per500gInr: 630, etaBusinessDays: [4, 8] },
  AE: { baseInr: 700, per500gInr: 450, etaBusinessDays: [3, 6] },
  CA: { baseInr: 1150, per500gInr: 740, etaBusinessDays: [6, 10] },
  AU: { baseInr: 1550, per500gInr: 970, etaBusinessDays: [7, 12] },
  SG: { baseInr: 800, per500gInr: 500, etaBusinessDays: [4, 7] },
  DE: { baseInr: 1000, per500gInr: 640, etaBusinessDays: [5, 9] },
  FR: { baseInr: 1000, per500gInr: 640, etaBusinessDays: [5, 9] },
  // Domestic India — a flat ₹100 regardless of weight (per500g = 0 makes
  // the rate weight-independent). Made-in-India pieces ship within India
  // on this single low rate.
  IN: { baseInr: 100, per500gInr: 0, etaBusinessDays: [2, 5] },
};

/**
 * Fallback for "Other" (out-of-list) destinations — a conservative
 * worldwide rate so a buyer anywhere can still check out. Duties + taxes
 * aren't quoted (no profile), so these orders are non-DDP: the buyer pays
 * import charges at delivery. Replaced by the real carrier's per-country
 * rate when Xindus/DHL light up.
 */
const DEFAULT_INTL_TARIFF: Tariff = { baseInr: 1700, per500gInr: 1000, etaBusinessDays: [8, 18] };

export function quoteMockRate(input: LogisticsRateInput): LogisticsRateResult {
  if (input.weightG > MAX_WEIGHT_G) {
    return {
      ok: false,
      miss: {
        reason: "weight_exceeds_max",
        message: `Shipments over ${MAX_WEIGHT_G / 1000} kg need a freight quote — split into smaller packages.`,
      },
    };
  }
  // Out-of-list destinations fall back to a flat worldwide rate so any buyer
  // can check out (duties settle at delivery — see DEFAULT_INTL_TARIFF).
  const tariff = TARIFFS[input.toCountry] ?? DEFAULT_INTL_TARIFF;
  // First 500g is in `base`; round up so 501g costs the same as 999g.
  const weight = Math.max(0, input.weightG);
  const billable500gPackets = weight <= 500 ? 0 : Math.ceil((weight - 500) / 500);
  const inr = tariff.baseInr + billable500gPackets * tariff.per500gInr;
  return {
    ok: true,
    rate: {
      amountInrMinor: inr * 100,
      etaBusinessDays: tariff.etaBusinessDays,
      carrier: "mock",
      serviceLevel: "standard",
    },
  };
}

export class MockLogisticsProvider implements LogisticsProvider {
  readonly name = "mock" as const;
  readonly supportedQuoteCurrencies = ["INR"] as const;

  async getRate(input: LogisticsRateInput): Promise<LogisticsRateResult> {
    return quoteMockRate(input);
  }

  async bookShipment(input: BookShipmentInput): Promise<BookShipmentResult> {
    // Every destination is bookable in the mock — in-list countries and the
    // "Other" fallback alike — so a seller can fulfil any order placed.
    void input;
    const id = randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();
    return {
      ok: true,
      providerShipmentId: `ship_mock_${id.toLowerCase()}`,
      awb: `MOCK${id}`,
      labelUrl: `https://example.test/labels/mock/${id}.pdf`,
      carrier: "mock",
    };
  }

  async getLabel(providerShipmentId: string): Promise<LabelResult> {
    if (!providerShipmentId.startsWith("ship_mock_")) {
      return { ok: false, reason: "not_found", message: "Not a mock shipment id." };
    }
    const id = providerShipmentId.replace("ship_mock_", "").toUpperCase();
    return { ok: true, labelUrl: `https://example.test/labels/mock/${id}.pdf` };
  }

  async track(awb: string): Promise<TrackResult> {
    if (!awb.startsWith("MOCK")) {
      return { ok: false, reason: "not_found", message: "Not a mock AWB." };
    }
    // Deterministic synthetic timeline; useful for dev demos.
    const now = Date.now();
    return {
      ok: true,
      events: [
        { at: new Date(now - 3 * 86400_000).toISOString(), status: "picked_up", location: "Delhi" },
        {
          at: new Date(now - 2 * 86400_000).toISOString(),
          status: "in_transit",
          location: "DEL hub",
        },
        { at: new Date(now - 1 * 86400_000).toISOString(), status: "customs_cleared" },
      ],
    };
  }
}

export const MOCK_LOGISTICS_TARIFFS = TARIFFS;
export const MOCK_LOGISTICS_MAX_WEIGHT_G = MAX_WEIGHT_G;
