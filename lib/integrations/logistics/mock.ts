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

import type { LogisticsProvider, LogisticsRateInput, LogisticsRateResult } from "./types";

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
};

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
  const tariff = TARIFFS[input.toCountry];
  if (!tariff) {
    return {
      ok: false,
      miss: {
        reason: "unsupported_country",
        message: `We don't ship to ${input.toCountry} yet — try a supported destination.`,
      },
    };
  }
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
  readonly supportedQuoteCurrencies = ["INR"] as const;
  async getRate(input: LogisticsRateInput): Promise<LogisticsRateResult> {
    return quoteMockRate(input);
  }
}

export const MOCK_LOGISTICS_TARIFFS = TARIFFS;
export const MOCK_LOGISTICS_MAX_WEIGHT_G = MAX_WEIGHT_G;
