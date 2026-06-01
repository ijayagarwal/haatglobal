/**
 * FedExProvider — FedEx Ship Manager API behind the LogisticsProvider
 * seam. Plan P4.C037.
 *
 * FedEx's auth is two-step OAuth (client credentials → bearer token,
 * tokens valid ~1 hour). We cache the token in-process between calls
 * so a busy worker doesn't hit /oauth/token on every quote.
 *
 * The router's cheapest-valid pick will frequently choose FedEx for
 * North America + ASEAN; DHL beats it for premium Europe; India Post
 * undercuts for SAARC.
 *
 * Endpoints:
 *   POST /oauth/token              → client-credentials grant
 *   POST /rate/v1/rates/quotes     → quote
 *   POST /ship/v1/shipments        → book + label
 *   GET  /track/v1/trackingnumbers → track
 *
 * Pure helpers + env-bound factory split mirrors Xindus / DHL.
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

type FedExRateResponse = {
  output: {
    rateReplyDetails: Array<{
      serviceName: string;
      ratedShipmentDetails: Array<{
        totalNetCharge: number;
        currency: string;
      }>;
      commit?: { dateDetail?: { dayCxsFormat?: string } };
      transitTime?: string;
    }>;
  };
};

type FedExShipResponse = {
  output: {
    transactionShipments: Array<{
      masterTrackingNumber: string;
      pieceResponses: Array<{
        packageDocuments: Array<{ url?: string; contentType?: string }>;
      }>;
    }>;
  };
};

type FedExTrackResponse = {
  output: {
    completeTrackResults: Array<{
      trackResults: Array<{
        scanEvents?: Array<{
          date: string;
          eventType: string;
          eventDescription?: string;
          scanLocation?: { city?: string };
        }>;
      }>;
    }>;
  };
};

export class FedExProvider implements LogisticsProvider {
  readonly name = "fedex" as const;
  readonly supportedQuoteCurrencies: readonly Currency[] = ["INR"];

  private cachedToken: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly opts: {
      apiKey: string;
      apiSecret: string;
      accountNumber: string;
      baseUrl: string;
      now?: () => number;
      fetchImpl?: typeof fetch;
    },
  ) {}

  private get fetchImpl(): typeof fetch {
    return this.opts.fetchImpl ?? fetch;
  }

  private nowMs(): number {
    return this.opts.now ? this.opts.now() : Date.now();
  }

  /** OAuth client-credentials grant. Token cached with 60s safety margin. */
  private async getAccessToken(): Promise<string> {
    if (this.cachedToken && this.cachedToken.expiresAt - 60_000 > this.nowMs()) {
      return this.cachedToken.value;
    }
    const params = new URLSearchParams();
    params.set("grant_type", "client_credentials");
    params.set("client_id", this.opts.apiKey);
    params.set("client_secret", this.opts.apiSecret);
    const res = await this.fetchImpl(`${this.opts.baseUrl}/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: params,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`FedEx OAuth failed (${res.status}): ${text}`);
    }
    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.cachedToken = {
      value: data.access_token,
      expiresAt: this.nowMs() + data.expires_in * 1000,
    };
    return data.access_token;
  }

  private async authHeaders(): Promise<Record<string, string>> {
    const token = await this.getAccessToken();
    return {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    };
  }

  async getRate(input: LogisticsRateInput): Promise<LogisticsRateResult> {
    const body = fedexRateRequestBody({ ...input, accountNumber: this.opts.accountNumber });
    const res = await this.fetchImpl(`${this.opts.baseUrl}/rate/v1/rates/quotes`, {
      method: "POST",
      headers: await this.authHeaders(),
      body: JSON.stringify(body),
    });
    if (res.status === 422 || res.status === 404) {
      return {
        ok: false,
        miss: {
          reason: "unsupported_country",
          message: `FedEx doesn't quote ${input.toCountry}.`,
        },
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        miss: { reason: "provider_error", message: `FedEx ${res.status}.` },
      };
    }
    return mapFedExRate(await res.json());
  }

  async bookShipment(input: BookShipmentInput): Promise<BookShipmentResult> {
    const res = await this.fetchImpl(`${this.opts.baseUrl}/ship/v1/shipments`, {
      method: "POST",
      headers: await this.authHeaders(),
      body: JSON.stringify(
        fedexShipRequestBody({ ...input, accountNumber: this.opts.accountNumber }),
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
        message: `FedEx ship failed (${res.status}).`,
      };
    }
    const data = (await res.json()) as FedExShipResponse;
    const shipment = data.output.transactionShipments[0];
    if (!shipment) {
      return { ok: false, reason: "provider_error", message: "FedEx returned no shipment." };
    }
    const label = shipment.pieceResponses[0]?.packageDocuments[0];
    return {
      ok: true,
      providerShipmentId: shipment.masterTrackingNumber,
      awb: shipment.masterTrackingNumber,
      labelUrl: label?.url ?? "",
      carrier: "fedex",
    };
  }

  async getLabel(providerShipmentId: string): Promise<LabelResult> {
    // FedEx labels are returned at ship time + retrievable separately
    // via the same shipment-lookup. Stub: we treat label fetch by id
    // as not-found in the API surface since real impl needs the
    // associated shipment record.
    return {
      ok: false,
      reason: "not_found",
      message: `FedEx label retrieval by id (${providerShipmentId}) not implemented yet — labels are returned at ship time.`,
    };
  }

  async track(awb: string): Promise<TrackResult> {
    const res = await this.fetchImpl(`${this.opts.baseUrl}/track/v1/trackingnumbers`, {
      method: "POST",
      headers: await this.authHeaders(),
      body: JSON.stringify({
        includeDetailedScans: true,
        trackingInfo: [{ trackingNumberInfo: { trackingNumber: awb } }],
      }),
    });
    if (res.status === 404) {
      return { ok: false, reason: "not_found", message: "AWB not found." };
    }
    if (!res.ok) {
      return { ok: false, reason: "provider_error", message: `FedEx tracking ${res.status}.` };
    }
    const data = (await res.json()) as FedExTrackResponse;
    const scans = data.output.completeTrackResults[0]?.trackResults[0]?.scanEvents ?? [];
    return {
      ok: true,
      events: scans.map((s) => ({
        at: s.date,
        status: s.eventType,
        note: s.eventDescription,
        location: s.scanLocation?.city,
      })),
    };
  }
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

export function fedexRateRequestBody(input: LogisticsRateInput & { accountNumber: string }): {
  accountNumber: { value: string };
  requestedShipment: {
    shipper: { address: { postalCode: string; countryCode: string } };
    recipient: { address: { postalCode: string; countryCode: string } };
    rateRequestType: ["LIST"];
    preferredCurrency: "INR";
    requestedPackageLineItems: Array<{ weight: { units: "KG"; value: number } }>;
  };
} {
  return {
    accountNumber: { value: input.accountNumber },
    requestedShipment: {
      shipper: { address: { postalCode: "110001", countryCode: input.fromCountry } },
      recipient: { address: { postalCode: "00000", countryCode: input.toCountry } },
      rateRequestType: ["LIST"],
      preferredCurrency: "INR",
      requestedPackageLineItems: [
        {
          weight: {
            units: "KG",
            value: Math.round((input.weightG / 1000) * 10) / 10,
          },
        },
      ],
    },
  };
}

export function fedexShipRequestBody(input: BookShipmentInput & { accountNumber: string }): {
  accountNumber: { value: string };
  requestedShipment: {
    shipper: {
      contact: { personName: string };
      address: { postalCode: string; countryCode: string; city: string };
    };
    recipients: Array<{
      contact: { personName: string };
      address: { postalCode: string; countryCode: string; city: string };
    }>;
    serviceType: "INTERNATIONAL_PRIORITY";
    packagingType: "YOUR_PACKAGING";
    customsClearanceDetail: {
      dutiesPayment: { paymentType: "SENDER" };
      commodities: Array<{
        description: string;
        countryOfManufacture: "IN";
        quantity: 1;
        quantityUnits: "PCS";
        unitPrice: { amount: number; currency: "INR" };
        customsValue: { amount: number; currency: "INR" };
        weight: { units: "KG"; value: number };
        harmonizedCode: string;
      }>;
    };
    requestedPackageLineItems: Array<{ weight: { units: "KG"; value: number } }>;
  };
} {
  const declaredInr = Math.round(input.declaredValueInrMinor / 100);
  const weightKg = Math.round((input.weightG / 1000) * 10) / 10;
  return {
    accountNumber: { value: input.accountNumber },
    requestedShipment: {
      shipper: {
        contact: { personName: "haat seller" },
        address: { postalCode: input.pickupPincode, countryCode: "IN", city: input.pickupCity },
      },
      recipients: [
        {
          contact: { personName: input.toFullName },
          address: {
            postalCode: input.toPostalCode,
            countryCode: input.toCountry,
            city: input.toCity,
          },
        },
      ],
      serviceType: "INTERNATIONAL_PRIORITY",
      packagingType: "YOUR_PACKAGING",
      customsClearanceDetail: {
        dutiesPayment: { paymentType: "SENDER" },
        commodities: [
          {
            description: `HS ${input.hsCode}`,
            countryOfManufacture: "IN",
            quantity: 1,
            quantityUnits: "PCS",
            unitPrice: { amount: declaredInr, currency: "INR" },
            customsValue: { amount: declaredInr, currency: "INR" },
            weight: { units: "KG", value: weightKg },
            harmonizedCode: input.hsCode,
          },
        ],
      },
      requestedPackageLineItems: [{ weight: { units: "KG", value: weightKg } }],
    },
  };
}

export function mapFedExRate(data: FedExRateResponse): LogisticsRateResult {
  // FedEx returns multiple services (Priority, Economy, …). Pick the
  // cheapest INR-priced one.
  const options = data.output.rateReplyDetails
    .map((r) => {
      const charge = r.ratedShipmentDetails.find((c) => c.currency === "INR");
      if (!charge) return null;
      // Transit time is typed like "FIVE_DAYS" / "TWO_DAYS"; cheap parse.
      const days = parseFedExTransit(r.transitTime);
      return {
        amountInr: charge.totalNetCharge,
        days,
        serviceName: r.serviceName,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
  if (options.length === 0) {
    return {
      ok: false,
      miss: { reason: "provider_error", message: "FedEx returned no INR rates." },
    };
  }
  const cheapest = options.reduce((a, b) => (a.amountInr < b.amountInr ? a : b));
  return {
    ok: true,
    rate: {
      amountInrMinor: Math.round(cheapest.amountInr * 100),
      etaBusinessDays: [Math.max(1, cheapest.days - 1), cheapest.days + 2],
      carrier: "fedex",
      serviceLevel: cheapest.serviceName.toLowerCase().includes("priority")
        ? "express"
        : "standard",
    },
  };
}

/** Map FedEx's text-encoded transit time to a numeric midpoint day. */
function parseFedExTransit(value: string | undefined): number {
  if (!value) return 7;
  const map: Record<string, number> = {
    ONE_DAY: 1,
    TWO_DAYS: 2,
    THREE_DAYS: 3,
    FOUR_DAYS: 4,
    FIVE_DAYS: 5,
    SIX_DAYS: 6,
    SEVEN_DAYS: 7,
    EIGHT_DAYS: 8,
    NINE_DAYS: 9,
    TEN_DAYS: 10,
  };
  return map[value] ?? 7;
}
