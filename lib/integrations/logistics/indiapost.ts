/**
 * IndiaPostProvider — Pickrr aggregator behind the LogisticsProvider
 * seam. Plan P4.C037.
 *
 * Why Pickrr and not India Post direct: India Post's own API
 * (SpeedPost) ships and ships, but registration is slow + the
 * cross-border surface area is limited. Pickrr aggregates India Post
 * + Bluedart + DTDC behind one merchant API + handles the customs
 * paperwork for the SAARC / domestic lanes where haat needs the
 * cheapest cross-border option. The provider name stays "indiapost"
 * because that's how the buyer sees it on the label.
 *
 * If/when haat moves to India Post direct, this file's the only
 * thing that changes — the LogisticsProvider interface holds.
 *
 * Endpoints (Pickrr v1):
 *   POST /api/rate                 → quote
 *   POST /api/shipment             → book + label
 *   GET  /api/shipment/{id}/label  → refetch label
 *   GET  /api/track?awb=...        → track
 */

import type { Currency } from "@/lib/fx/types";
import type {
  BookShipmentInput,
  BookShipmentResult,
  LabelResult,
  LogisticsProvider,
  LogisticsRateInput,
  LogisticsRateResult,
  TrackResult,
} from "./types";

type IndiaPostRateResponse = {
  rate_inr: number;
  eta_days: { min: number; max: number };
  service_level: "standard" | "express";
};

type IndiaPostShipmentResponse = {
  shipment_id: string;
  awb: string;
  label_url: string;
};

type IndiaPostTrackResponse = {
  events: Array<{
    timestamp: string;
    status: string;
    location?: string;
    description?: string;
  }>;
};

export class IndiaPostProvider implements LogisticsProvider {
  readonly name = "indiapost" as const;
  readonly supportedQuoteCurrencies: readonly Currency[] = ["INR"];

  constructor(
    private readonly opts: {
      apiKey: string;
      baseUrl: string;
      fetchImpl?: typeof fetch;
    },
  ) {}

  private get fetchImpl(): typeof fetch {
    return this.opts.fetchImpl ?? fetch;
  }

  private get authHeaders(): Record<string, string> {
    return {
      "content-type": "application/json",
      "X-API-Key": this.opts.apiKey,
    };
  }

  async getRate(input: LogisticsRateInput): Promise<LogisticsRateResult> {
    const body = indiaPostRateRequestBody(input);
    const res = await this.fetchImpl(`${this.opts.baseUrl}/api/rate`, {
      method: "POST",
      headers: this.authHeaders,
      body: JSON.stringify(body),
    });
    if (res.status === 422 || res.status === 404) {
      return {
        ok: false,
        miss: {
          reason: "unsupported_country",
          message: `India Post / Pickrr doesn't serve ${input.toCountry}.`,
        },
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        miss: {
          reason: "provider_error",
          message: `India Post ${res.status}.`,
        },
      };
    }
    return mapIndiaPostRate(await res.json());
  }

  async bookShipment(input: BookShipmentInput): Promise<BookShipmentResult> {
    const res = await this.fetchImpl(`${this.opts.baseUrl}/api/shipment`, {
      method: "POST",
      headers: this.authHeaders,
      body: JSON.stringify(indiaPostShipmentRequestBody(input)),
    });
    if (res.status === 422) {
      return { ok: false, reason: "unserviceable", message: await res.text().catch(() => "") };
    }
    if (res.status === 400) {
      return { ok: false, reason: "invalid_input", message: await res.text().catch(() => "") };
    }
    if (!res.ok) {
      return {
        ok: false,
        reason: "provider_error",
        message: `India Post book ${res.status}.`,
      };
    }
    const data = (await res.json()) as IndiaPostShipmentResponse;
    return {
      ok: true,
      providerShipmentId: data.shipment_id,
      awb: data.awb,
      labelUrl: data.label_url,
      carrier: "indiapost",
    };
  }

  async getLabel(providerShipmentId: string): Promise<LabelResult> {
    const res = await this.fetchImpl(
      `${this.opts.baseUrl}/api/shipment/${encodeURIComponent(providerShipmentId)}/label`,
      { method: "GET", headers: this.authHeaders },
    );
    if (res.status === 404)
      return { ok: false, reason: "not_found", message: "Shipment not found." };
    if (res.status === 410) return { ok: false, reason: "expired", message: "Label URL expired." };
    if (!res.ok) {
      return {
        ok: false,
        reason: "provider_error",
        message: `India Post label ${res.status}.`,
      };
    }
    const data = (await res.json()) as { label_url: string };
    return { ok: true, labelUrl: data.label_url };
  }

  async track(awb: string): Promise<TrackResult> {
    const res = await this.fetchImpl(
      `${this.opts.baseUrl}/api/track?awb=${encodeURIComponent(awb)}`,
      { method: "GET", headers: this.authHeaders },
    );
    if (res.status === 404) return { ok: false, reason: "not_found", message: "AWB not found." };
    if (!res.ok) {
      return {
        ok: false,
        reason: "provider_error",
        message: `India Post tracking ${res.status}.`,
      };
    }
    const data = (await res.json()) as IndiaPostTrackResponse;
    return {
      ok: true,
      events: data.events.map((e) => ({
        at: e.timestamp,
        status: e.status,
        location: e.location,
        note: e.description,
      })),
    };
  }
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

export function indiaPostRateRequestBody(input: LogisticsRateInput): {
  from_country: string;
  to_country: string;
  weight_g: number;
  declared_value_inr: number;
} {
  return {
    from_country: input.fromCountry,
    to_country: input.toCountry,
    weight_g: input.weightG,
    declared_value_inr: Math.round(input.declaredValueInrMinor / 100),
  };
}

export function indiaPostShipmentRequestBody(input: BookShipmentInput): {
  pickup: { pincode: string; city: string };
  to: {
    country: string;
    city: string;
    postal_code: string;
    name: string;
  };
  weight_g: number;
  declared_value_inr: number;
  hs_code: string;
  order_ref: string;
} {
  return {
    pickup: { pincode: input.pickupPincode, city: input.pickupCity },
    to: {
      country: input.toCountry,
      city: input.toCity,
      postal_code: input.toPostalCode,
      name: input.toFullName,
    },
    weight_g: input.weightG,
    declared_value_inr: Math.round(input.declaredValueInrMinor / 100),
    hs_code: input.hsCode,
    order_ref: input.orderId,
  };
}

export function mapIndiaPostRate(data: IndiaPostRateResponse): LogisticsRateResult {
  return {
    ok: true,
    rate: {
      amountInrMinor: Math.round(data.rate_inr * 100),
      etaBusinessDays: [data.eta_days.min, data.eta_days.max],
      carrier: "indiapost",
      serviceLevel: data.service_level,
    },
  };
}
