/**
 * DhlExpressProvider — MyDHL API behind the LogisticsProvider seam.
 * Plan P4.C037.
 *
 * DHL Express is the premium-tier carrier — fast, expensive, broad
 * country coverage. The router's cheapest-valid pick rarely lands on
 * DHL unless other carriers refuse the destination.
 *
 * Auth: bearer API key + account number on the request body. The
 * account number lives on the shipper block of every label DHL prints,
 * so this isn't sensitive in the keychain sense — just the partner-
 * identification handle.
 *
 * No `@dhl/express` package: pure fetch + node:crypto. Same pattern
 * as Xindus / Stripe / Razorpay — keeps deps tight + the mapping
 * surface explicit.
 *
 * Endpoints used:
 *   POST /rates                          → quote
 *   POST /shipments                      → book + label
 *   GET  /shipments/{id}/label           → refetch label
 *   GET  /shipments/{awb}/tracking       → track
 *
 * Pure helpers (request/response mappers) exported for tests; the
 * env-bound factory lives in dhl-env.ts.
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

type DhlRateResponse = {
  products: Array<{
    productName: string;
    totalPrice: Array<{ price: number; currencyType: string; priceCurrency: string }>;
    deliveryCapabilities: { totalTransitDays?: number };
  }>;
};

type DhlShipmentResponse = {
  shipmentTrackingNumber: string;
  documents: Array<{ imageFormat: string; content?: string; url?: string }>;
};

type DhlTrackResponse = {
  shipments: Array<{
    events: Array<{
      timestamp: string;
      description: string;
      typeCode: string;
      location?: { address?: { addressLocality?: string } };
    }>;
  }>;
};

export class DhlExpressProvider implements LogisticsProvider {
  readonly name = "dhl" as const;
  readonly supportedQuoteCurrencies: readonly Currency[] = ["INR"];

  constructor(
    private readonly opts: {
      apiKey: string;
      baseUrl: string;
      accountNumber: string;
      fetchImpl?: typeof fetch;
    },
  ) {}

  private get fetchImpl(): typeof fetch {
    return this.opts.fetchImpl ?? fetch;
  }

  private get authHeaders(): Record<string, string> {
    return {
      "content-type": "application/json",
      "DHL-API-Key": this.opts.apiKey,
    };
  }

  async getRate(input: LogisticsRateInput): Promise<LogisticsRateResult> {
    const body = dhlRateRequestBody({ ...input, accountNumber: this.opts.accountNumber });
    const res = await this.fetchImpl(`${this.opts.baseUrl}/rates`, {
      method: "POST",
      headers: this.authHeaders,
      body: JSON.stringify(body),
    });
    if (res.status === 422) {
      return {
        ok: false,
        miss: { reason: "unsupported_country", message: `DHL doesn't serve ${input.toCountry}.` },
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        miss: {
          reason: "provider_error",
          message: `DHL rates rejected (${res.status}): ${res.statusText}`,
        },
      };
    }
    return mapDhlRate(await res.json());
  }

  async bookShipment(input: BookShipmentInput): Promise<BookShipmentResult> {
    const res = await this.fetchImpl(`${this.opts.baseUrl}/shipments`, {
      method: "POST",
      headers: this.authHeaders,
      body: JSON.stringify(
        dhlShipmentRequestBody({ ...input, accountNumber: this.opts.accountNumber }),
      ),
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
        message: `DHL book failed (${res.status}).`,
      };
    }
    const data = (await res.json()) as DhlShipmentResponse;
    const label = data.documents.find((d) => d.imageFormat === "PDF");
    return {
      ok: true,
      providerShipmentId: data.shipmentTrackingNumber,
      awb: data.shipmentTrackingNumber,
      labelUrl: label?.url ?? "",
      carrier: "dhl",
    };
  }

  async getLabel(providerShipmentId: string): Promise<LabelResult> {
    const res = await this.fetchImpl(
      `${this.opts.baseUrl}/shipments/${encodeURIComponent(providerShipmentId)}/label`,
      { method: "GET", headers: this.authHeaders },
    );
    if (res.status === 404)
      return { ok: false, reason: "not_found", message: "Shipment not found." };
    if (!res.ok) {
      return { ok: false, reason: "provider_error", message: `DHL label fetch ${res.status}.` };
    }
    const data = (await res.json()) as { documents: Array<{ url?: string }> };
    const url = data.documents[0]?.url;
    if (!url) return { ok: false, reason: "expired", message: "Label URL expired." };
    return { ok: true, labelUrl: url };
  }

  async track(awb: string): Promise<TrackResult> {
    const res = await this.fetchImpl(
      `${this.opts.baseUrl}/shipments/${encodeURIComponent(awb)}/tracking`,
      { method: "GET", headers: this.authHeaders },
    );
    if (res.status === 404) return { ok: false, reason: "not_found", message: "AWB not found." };
    if (!res.ok) {
      return { ok: false, reason: "provider_error", message: `DHL tracking ${res.status}.` };
    }
    const data = (await res.json()) as DhlTrackResponse;
    const events = data.shipments[0]?.events ?? [];
    return {
      ok: true,
      events: events.map((e) => ({
        at: e.timestamp,
        status: e.typeCode,
        note: e.description,
        location: e.location?.address?.addressLocality,
      })),
    };
  }
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

export function dhlRateRequestBody(input: LogisticsRateInput & { accountNumber: string }): {
  customerDetails: {
    shipperDetails: { postalCode: string; cityName: string; countryCode: string };
    receiverDetails: { postalCode: string; cityName: string; countryCode: string };
  };
  accounts: Array<{ typeCode: "shipper"; number: string }>;
  packages: Array<{
    weight: number;
    dimensions: { length: number; width: number; height: number };
  }>;
  plannedShippingDateAndTime: string;
} {
  return {
    customerDetails: {
      shipperDetails: { postalCode: "110001", cityName: "Delhi", countryCode: input.fromCountry },
      receiverDetails: {
        postalCode: "00000",
        cityName: "Destination",
        countryCode: input.toCountry,
      },
    },
    accounts: [{ typeCode: "shipper", number: input.accountNumber }],
    packages: [
      {
        // DHL takes kg with 1 decimal; convert from grams.
        weight: Math.round((input.weightG / 1000) * 10) / 10,
        // Dimensions default — without per-product dims at rate time the
        // carrier uses the package weight band; not lying, but the rate
        // is volumetric-vs-actual whichever is greater for premium DHL.
        dimensions: { length: 20, width: 20, height: 10 },
      },
    ],
    plannedShippingDateAndTime: new Date(Date.now() + 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 19)
      .concat(" GMT+05:30"),
  };
}

export function dhlShipmentRequestBody(input: BookShipmentInput & { accountNumber: string }): {
  plannedShippingDateAndTime: string;
  productCode: "P";
  accounts: Array<{ typeCode: "shipper"; number: string }>;
  customerDetails: {
    shipperDetails: {
      postalAddress: { postalCode: string; cityName: string; countryCode: string };
    };
    receiverDetails: {
      postalAddress: { postalCode: string; cityName: string; countryCode: string };
      contactInformation: { fullName: string };
    };
  };
  content: {
    unitOfMeasurement: "metric";
    isCustomsDeclarable: true;
    declaredValue: number;
    declaredValueCurrency: "INR";
    description: string;
    incoterm: "DAP";
  };
  packages: Array<{
    weight: number;
    dimensions: { length: number; width: number; height: number };
  }>;
} {
  return {
    plannedShippingDateAndTime: new Date(Date.now() + 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 19)
      .concat(" GMT+05:30"),
    productCode: "P", // "Express Worldwide" — DHL's standard cross-border
    accounts: [{ typeCode: "shipper", number: input.accountNumber }],
    customerDetails: {
      shipperDetails: {
        postalAddress: {
          postalCode: input.pickupPincode,
          cityName: input.pickupCity,
          countryCode: "IN",
        },
      },
      receiverDetails: {
        postalAddress: {
          postalCode: input.toPostalCode,
          cityName: input.toCity,
          countryCode: input.toCountry,
        },
        contactInformation: { fullName: input.toFullName },
      },
    },
    content: {
      unitOfMeasurement: "metric",
      isCustomsDeclarable: true,
      declaredValue: Math.round(input.declaredValueInrMinor / 100),
      declaredValueCurrency: "INR",
      description: `HS ${input.hsCode}`,
      incoterm: "DAP", // Delivered-At-Place — buyer pays no extra
    },
    packages: [
      {
        weight: Math.round((input.weightG / 1000) * 10) / 10,
        dimensions: { length: 20, width: 20, height: 10 },
      },
    ],
  };
}

export function mapDhlRate(data: DhlRateResponse): LogisticsRateResult {
  // DHL returns multiple products (Express Worldwide, Economy Select,
  // etc.). Pick the cheapest INR-priced one — the buyer doesn't see
  // the product distinction, they see one number per carrier.
  const inrOptions = data.products
    .map((p) => {
      const inr = p.totalPrice.find((tp) => tp.priceCurrency === "INR");
      if (!inr) return null;
      const days = p.deliveryCapabilities.totalTransitDays ?? 7;
      return { amountInr: inr.price, transitDays: days, productName: p.productName };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);
  if (inrOptions.length === 0) {
    return {
      ok: false,
      miss: {
        reason: "provider_error",
        message: "DHL returned no INR-priced products for this lane.",
      },
    };
  }
  const cheapest = inrOptions.reduce((a, b) => (a.amountInr < b.amountInr ? a : b));
  return {
    ok: true,
    rate: {
      amountInrMinor: Math.round(cheapest.amountInr * 100),
      // DHL doesn't return an ETA window in the same shape; treat its
      // single transitDays as the midpoint + widen ±1 for buyer copy.
      etaBusinessDays: [Math.max(1, cheapest.transitDays - 1), cheapest.transitDays + 1],
      carrier: "dhl",
      serviceLevel: cheapest.productName.toLowerCase().includes("express") ? "express" : "standard",
    },
  };
}
