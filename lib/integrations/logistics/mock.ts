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
import {
  DEFAULT_SHIPPING,
  type ShippingSettings,
  type ShippingTariff,
} from "@/lib/settings/schema";
import type {
  BookShipmentInput,
  BookShipmentResult,
  LabelResult,
  LogisticsProvider,
  LogisticsRateInput,
  LogisticsRateResult,
  TrackResult,
} from "./types";

/**
 * The rate card checkout charges while sellers book their own couriers.
 * Its values live in admin settings (/admin/settings/shipping, stored in
 * platform_settings → "shipping"); DEFAULT_SHIPPING in lib/settings/schema
 * is the card haat launched with and the fallback when nothing is stored.
 *
 *   price = base (first 500 g) + per-500 g × each extra 500 g or part of it
 *
 * Destinations without their own row ("Other" at checkout) use the
 * rest-of-world row; those orders are non-DDP (no duty profile), so the
 * buyer settles import charges at delivery.
 */
export function tariffFor(card: ShippingSettings, country: string): ShippingTariff {
  return card.rates[country] ?? card.restOfWorld;
}

/** Shipping for one parcel against a given rate card — pure. */
export function quoteRateFromCard(
  card: ShippingSettings,
  input: LogisticsRateInput,
): LogisticsRateResult {
  if (input.weightG > card.maxWeightG) {
    return {
      ok: false,
      miss: {
        reason: "weight_exceeds_max",
        message: `Shipments over ${card.maxWeightG / 1000} kg need a freight quote — split into smaller packages.`,
      },
    };
  }
  const tariff = tariffFor(card, input.toCountry);
  // First 500g is in `base`; round up so 501g costs the same as 999g.
  const weight = Math.max(0, input.weightG);
  const billable500gPackets = weight <= 500 ? 0 : Math.ceil((weight - 500) / 500);
  const inr = tariff.baseInr + billable500gPackets * tariff.per500gInr;
  return {
    ok: true,
    rate: {
      amountInrMinor: inr * 100,
      etaBusinessDays: [tariff.etaMin, tariff.etaMax],
      carrier: "mock",
      serviceLevel: "standard",
    },
  };
}

/** The launch rate card (no admin overrides). Pure fallback for tests and
 *  the pure landed-cost modules. */
export function quoteMockRate(input: LogisticsRateInput): LogisticsRateResult {
  return quoteRateFromCard(DEFAULT_SHIPPING, input);
}

export class MockLogisticsProvider implements LogisticsProvider {
  readonly name = "mock" as const;
  readonly supportedQuoteCurrencies = ["INR"] as const;

  /**
   * @param loadRateCard the admin-configured card (server code passes
   *   getSettings("shipping")); omitted → the launch defaults.
   */
  constructor(private readonly loadRateCard?: () => Promise<ShippingSettings>) {}

  async getRate(input: LogisticsRateInput): Promise<LogisticsRateResult> {
    const card = this.loadRateCard ? await this.loadRateCard() : DEFAULT_SHIPPING;
    return quoteRateFromCard(card, input);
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

/** The launch card's tariffs and weight ceiling, for tests + references. */
export const MOCK_LOGISTICS_TARIFFS = DEFAULT_SHIPPING.rates;
export const MOCK_LOGISTICS_MAX_WEIGHT_G = DEFAULT_SHIPPING.maxWeightG;
