/**
 * XindusLogisticsProvider — Build Spec §15, Plan P4.C032.
 *
 * Xindus is haat's primary cross-border logistics layer: they
 * aggregate DHL / FedEx / India Post / Aramex behind one merchant-
 * facing API + handle the customs paperwork (HS code lookup, CN22
 * declarations, FIRC alignment) sellers would otherwise file by hand.
 *
 * This provider wraps four operations behind the LogisticsProvider
 * interface:
 *
 *   getRate         POST /v1/rates       — single-shipment quote
 *   bookShipment    POST /v1/shipments   — book + get AWB + label URL
 *   getLabel        GET  /v1/shipments/{id}/label — refetch label
 *   track           GET  /v1/shipments/track?awb=… — pull events
 *
 * Auth: bearer API key signed against the merchant account. The
 * sandbox + prod base URLs differ; we read both from env.
 *
 * No `xindus` npm package: pure global fetch + node:crypto. Same
 * shape as the Razorpay / Stripe providers — keeps deps tight.
 *
 * Pure helpers (request/response mappers) are co-located + exported
 * for unit tests; the env-bound factory lives in `xindus-env.ts`.
 *
 * NOTE: Endpoint shapes here mirror Xindus's published v1 surface.
 * If Xindus rolls a breaking change, the change lands here without
 * touching the LogisticsProvider seam. Our route handlers / cart code
 * never see a Xindus-specific shape.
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

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export class XindusLogisticsProvider implements LogisticsProvider {
  readonly name = "xindus" as const;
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
      authorization: `Bearer ${this.opts.apiKey}`,
    };
  }

  async getRate(input: LogisticsRateInput): Promise<LogisticsRateResult> {
    const body = xindusRateRequestBody(input);
    const res = await this.fetchImpl(`${this.opts.baseUrl}/v1/rates`, {
      method: "POST",
      headers: this.authHeaders,
      body: JSON.stringify(body),
    });
    if (res.status === 422) {
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        miss: {
          reason: "unsupported_country",
          message: text || `Xindus doesn't serve ${input.toCountry}.`,
        },
      };
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        miss: {
          reason: "provider_error",
          message: `Xindus rates rejected (${res.status}): ${text || res.statusText}`,
        },
      };
    }
    const data = (await res.json()) as XindusRateResponse;
    return mapXindusRate(data);
  }

  async bookShipment(input: BookShipmentInput): Promise<BookShipmentResult> {
    const body = xindusBookRequestBody(input);
    const res = await this.fetchImpl(`${this.opts.baseUrl}/v1/shipments`, {
      method: "POST",
      headers: this.authHeaders,
      body: JSON.stringify(body),
    });
    if (res.status === 422) {
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        reason: "unserviceable",
        message: text || "Destination unserviceable at the requested service level.",
      };
    }
    if (res.status === 400) {
      const text = await res.text().catch(() => "");
      return { ok: false, reason: "invalid_input", message: text || "Bad shipment payload." };
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        reason: "provider_error",
        message: `Xindus book failed (${res.status}): ${text || res.statusText}`,
      };
    }
    const data = (await res.json()) as XindusShipmentResponse;
    return {
      ok: true,
      providerShipmentId: data.id,
      awb: data.awb,
      labelUrl: data.label_url,
      carrier: "xindus",
    };
  }

  async getLabel(providerShipmentId: string): Promise<LabelResult> {
    const res = await this.fetchImpl(
      `${this.opts.baseUrl}/v1/shipments/${encodeURIComponent(providerShipmentId)}/label`,
      { method: "GET", headers: this.authHeaders },
    );
    if (res.status === 404) {
      return { ok: false, reason: "not_found", message: "Shipment not found." };
    }
    if (res.status === 410) {
      return { ok: false, reason: "expired", message: "Label URL expired — refetch failed." };
    }
    if (!res.ok) {
      return {
        ok: false,
        reason: "provider_error",
        message: `Xindus label fetch failed (${res.status}).`,
      };
    }
    const data = (await res.json()) as { label_url: string };
    return { ok: true, labelUrl: data.label_url };
  }

  async track(awb: string): Promise<TrackResult> {
    const res = await this.fetchImpl(
      `${this.opts.baseUrl}/v1/shipments/track?awb=${encodeURIComponent(awb)}`,
      { method: "GET", headers: this.authHeaders },
    );
    if (res.status === 404) {
      return { ok: false, reason: "not_found", message: "AWB not recognised by Xindus." };
    }
    if (!res.ok) {
      return {
        ok: false,
        reason: "provider_error",
        message: `Xindus tracking failed (${res.status}).`,
      };
    }
    const data = (await res.json()) as XindusTrackResponse;
    return {
      ok: true,
      events: data.events.map((e) => ({
        at: e.timestamp,
        status: e.status,
        note: e.description,
        location: e.location,
      })),
    };
  }
}

// ---------------------------------------------------------------------------
// Response shapes (the only Xindus-specific surface; pure helpers
// exported below transform to our canonical results)
// ---------------------------------------------------------------------------

type XindusRateResponse = {
  amount: { value: number; currency: string }; // value in major units (rupees)
  eta_business_days: { min: number; max: number };
  service_level: "standard" | "express";
};

type XindusShipmentResponse = {
  id: string;
  awb: string;
  label_url: string;
};

type XindusTrackResponse = {
  events: Array<{
    timestamp: string;
    status: string;
    description?: string;
    location?: string;
  }>;
};

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

/** Build the body for POST /v1/rates. */
export function xindusRateRequestBody(input: LogisticsRateInput): {
  from: { country: string };
  to: { country: string };
  weight_g: number;
  declared_value_inr: number;
} {
  return {
    from: { country: input.fromCountry },
    to: { country: input.toCountry },
    weight_g: input.weightG,
    // Xindus's API takes declared value in rupees (whole units), not
    // paise. Our pipeline is minor-unit-only; convert at the boundary.
    declared_value_inr: Math.round(input.declaredValueInrMinor / 100),
  };
}

/** Build the body for POST /v1/shipments. */
export function xindusBookRequestBody(input: BookShipmentInput): {
  order_id: string;
  pickup: { pincode: string; city: string };
  to: {
    country: string;
    city: string;
    postal_code: string;
    recipient_name: string;
  };
  weight_g: number;
  declared_value_inr: number;
  hs_code: string;
} {
  return {
    order_id: input.orderId,
    pickup: { pincode: input.pickupPincode, city: input.pickupCity },
    to: {
      country: input.toCountry,
      city: input.toCity,
      postal_code: input.toPostalCode,
      recipient_name: input.toFullName,
    },
    weight_g: input.weightG,
    declared_value_inr: Math.round(input.declaredValueInrMinor / 100),
    hs_code: input.hsCode,
  };
}

/** Translate a Xindus rate response to the canonical LogisticsRate. */
export function mapXindusRate(data: XindusRateResponse): LogisticsRateResult {
  if (data.amount.currency !== "INR") {
    return {
      ok: false,
      miss: {
        reason: "provider_error",
        message: `Xindus returned non-INR rate (${data.amount.currency}).`,
      },
    };
  }
  return {
    ok: true,
    rate: {
      // Xindus returns rupees (major); convert to paise (minor).
      amountInrMinor: Math.round(data.amount.value * 100),
      etaBusinessDays: [data.eta_business_days.min, data.eta_business_days.max],
      carrier: "xindus",
      serviceLevel: data.service_level,
    },
  };
}
