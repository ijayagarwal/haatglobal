/**
 * FedExProvider unit tests — Plan P4.C040.
 *
 * Covers: pure helpers (request/response mappers), OAuth token caching,
 * fetch-boundary error mapping.
 */

import { describe, expect, it, vi } from "vitest";
import {
  FedExProvider,
  fedexRateRequestBody,
  fedexShipRequestBody,
  mapFedExRate,
} from "@/lib/integrations/logistics/fedex";

const BASE = "https://api.test.example/fedex";
const KEY = "fedex_test_key";
const SECRET = "fedex_test_secret";
const ACCOUNT = "456789012";

type FetchStep =
  | { kind: "oauth"; token: string; expiresIn: number }
  | { kind: "ok"; body: unknown; status?: number }
  | { kind: "status"; status: number; body?: string };

function makeFetch(steps: FetchStep[]) {
  let i = 0;
  return vi.fn(async () => {
    const step = steps[i];
    i += 1;
    if (!step) throw new Error("unexpected fetch call");
    if (step.kind === "oauth") {
      return new Response(
        JSON.stringify({ access_token: step.token, expires_in: step.expiresIn }),
        { status: 200 },
      );
    }
    if (step.kind === "ok") {
      return new Response(JSON.stringify(step.body), { status: step.status ?? 200 });
    }
    return new Response(step.body ?? "err", { status: step.status });
  });
}

function build(steps: FetchStep[], now: () => number = () => 0) {
  return new FedExProvider({
    apiKey: KEY,
    apiSecret: SECRET,
    accountNumber: ACCOUNT,
    baseUrl: BASE,
    fetchImpl: makeFetch(steps),
    now,
  });
}

describe("fedexRateRequestBody", () => {
  it("converts grams to kg + sets INR preferred currency", () => {
    const body = fedexRateRequestBody({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
      accountNumber: ACCOUNT,
    });
    expect(body.accountNumber.value).toBe(ACCOUNT);
    expect(body.requestedShipment.preferredCurrency).toBe("INR");
    expect(body.requestedShipment.requestedPackageLineItems[0]?.weight.value).toBe(0.5);
    expect(body.requestedShipment.recipient.address.countryCode).toBe("US");
  });
});

describe("fedexShipRequestBody", () => {
  it("sets harmonized code + customs declared value in INR", () => {
    const body = fedexShipRequestBody({
      orderId: "o1",
      pickupPincode: "221001",
      pickupCity: "Varanasi",
      toCountry: "US",
      toCity: "Brooklyn",
      toPostalCode: "11201",
      toFullName: "Buyer",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
      hsCode: "621410",
      accountNumber: ACCOUNT,
    });
    const commodity = body.requestedShipment.customsClearanceDetail.commodities[0];
    expect(commodity?.harmonizedCode).toBe("621410");
    expect(commodity?.customsValue.amount).toBe(24_000);
    expect(commodity?.customsValue.currency).toBe("INR");
    expect(body.requestedShipment.serviceType).toBe("INTERNATIONAL_PRIORITY");
  });
});

describe("mapFedExRate", () => {
  it("picks cheapest INR rate + maps transit string to days", () => {
    const result = mapFedExRate({
      output: {
        rateReplyDetails: [
          {
            serviceName: "International Priority",
            ratedShipmentDetails: [{ totalNetCharge: 2800, currency: "INR" }],
            transitTime: "THREE_DAYS",
          },
          {
            serviceName: "International Economy",
            ratedShipmentDetails: [{ totalNetCharge: 1500, currency: "INR" }],
            transitTime: "FIVE_DAYS",
          },
        ],
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rate.amountInrMinor).toBe(1500_00);
      expect(result.rate.serviceLevel).toBe("standard");
      expect(result.rate.etaBusinessDays).toEqual([4, 7]);
    }
  });

  it("marks Priority as express", () => {
    const result = mapFedExRate({
      output: {
        rateReplyDetails: [
          {
            serviceName: "International Priority",
            ratedShipmentDetails: [{ totalNetCharge: 2800, currency: "INR" }],
            transitTime: "TWO_DAYS",
          },
        ],
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rate.serviceLevel).toBe("express");
  });

  it("rejects lanes with no INR rate", () => {
    const result = mapFedExRate({
      output: {
        rateReplyDetails: [
          {
            serviceName: "International Priority",
            ratedShipmentDetails: [{ totalNetCharge: 35, currency: "USD" }],
            transitTime: "THREE_DAYS",
          },
        ],
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.miss.reason).toBe("provider_error");
  });
});

describe("FedExProvider OAuth token caching", () => {
  it("re-uses token across calls within expiry window", async () => {
    const fetchSteps: FetchStep[] = [
      { kind: "oauth", token: "tok1", expiresIn: 3600 },
      {
        kind: "ok",
        body: {
          output: {
            rateReplyDetails: [
              {
                serviceName: "Priority",
                ratedShipmentDetails: [{ totalNetCharge: 1500, currency: "INR" }],
                transitTime: "THREE_DAYS",
              },
            ],
          },
        },
      },
      {
        kind: "ok",
        body: {
          output: {
            rateReplyDetails: [
              {
                serviceName: "Priority",
                ratedShipmentDetails: [{ totalNetCharge: 1500, currency: "INR" }],
                transitTime: "THREE_DAYS",
              },
            ],
          },
        },
      },
    ];
    const fetchImpl = makeFetch(fetchSteps);
    const provider = new FedExProvider({
      apiKey: KEY,
      apiSecret: SECRET,
      accountNumber: ACCOUNT,
      baseUrl: BASE,
      fetchImpl,
      now: () => 0,
    });
    await provider.getRate({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
    });
    await provider.getRate({
      fromCountry: "IN",
      toCountry: "GB",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
    });
    // 1 OAuth + 2 rate calls = 3 fetches total (no second OAuth).
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("refetches the token when it's near expiry", async () => {
    const fetchSteps: FetchStep[] = [
      { kind: "oauth", token: "tok1", expiresIn: 30 }, // 30s — under 60s safety margin
      {
        kind: "ok",
        body: {
          output: {
            rateReplyDetails: [
              {
                serviceName: "Priority",
                ratedShipmentDetails: [{ totalNetCharge: 1500, currency: "INR" }],
                transitTime: "THREE_DAYS",
              },
            ],
          },
        },
      },
      { kind: "oauth", token: "tok2", expiresIn: 3600 },
      {
        kind: "ok",
        body: {
          output: {
            rateReplyDetails: [
              {
                serviceName: "Priority",
                ratedShipmentDetails: [{ totalNetCharge: 1500, currency: "INR" }],
                transitTime: "THREE_DAYS",
              },
            ],
          },
        },
      },
    ];
    const fetchImpl = makeFetch(fetchSteps);
    const provider = new FedExProvider({
      apiKey: KEY,
      apiSecret: SECRET,
      accountNumber: ACCOUNT,
      baseUrl: BASE,
      fetchImpl,
      now: () => 0,
    });
    await provider.getRate({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
    });
    await provider.getRate({
      fromCountry: "IN",
      toCountry: "GB",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });
});

describe("FedExProvider.getRate error mapping", () => {
  it("maps 422 to unsupported_country", async () => {
    const provider = build([
      { kind: "oauth", token: "tok", expiresIn: 3600 },
      { kind: "status", status: 422 },
    ]);
    const result = await provider.getRate({
      fromCountry: "IN",
      toCountry: "AQ",
      weightG: 1,
      declaredValueInrMinor: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.miss.reason).toBe("unsupported_country");
  });

  it("maps 404 to unsupported_country", async () => {
    const provider = build([
      { kind: "oauth", token: "tok", expiresIn: 3600 },
      { kind: "status", status: 404 },
    ]);
    const result = await provider.getRate({
      fromCountry: "IN",
      toCountry: "ZZ",
      weightG: 1,
      declaredValueInrMinor: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.miss.reason).toBe("unsupported_country");
  });

  it("maps 500 to provider_error", async () => {
    const provider = build([
      { kind: "oauth", token: "tok", expiresIn: 3600 },
      { kind: "status", status: 500 },
    ]);
    const result = await provider.getRate({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 1,
      declaredValueInrMinor: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.miss.reason).toBe("provider_error");
  });
});

describe("FedExProvider.bookShipment", () => {
  it("returns AWB + label URL on 200", async () => {
    const provider = build([
      { kind: "oauth", token: "tok", expiresIn: 3600 },
      {
        kind: "ok",
        body: {
          output: {
            transactionShipments: [
              {
                masterTrackingNumber: "794123456789",
                pieceResponses: [
                  {
                    packageDocuments: [
                      { url: "https://fedex.test/label.pdf", contentType: "application/pdf" },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
    ]);
    const result = await provider.bookShipment({
      orderId: "o1",
      pickupPincode: "221001",
      pickupCity: "Varanasi",
      toCountry: "US",
      toCity: "Brooklyn",
      toPostalCode: "11201",
      toFullName: "Buyer",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
      hsCode: "621410",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.awb).toBe("794123456789");
      expect(result.labelUrl).toBe("https://fedex.test/label.pdf");
      expect(result.carrier).toBe("fedex");
    }
  });

  it("maps 422 to unserviceable", async () => {
    const provider = build([
      { kind: "oauth", token: "tok", expiresIn: 3600 },
      { kind: "status", status: 422 },
    ]);
    const result = await provider.bookShipment({
      orderId: "o1",
      pickupPincode: "x",
      pickupCity: "x",
      toCountry: "AQ",
      toCity: "x",
      toPostalCode: "x",
      toFullName: "x",
      weightG: 1,
      declaredValueInrMinor: 1,
      hsCode: "0000",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("unserviceable");
  });
});

describe("FedExProvider.getLabel", () => {
  it("returns not_found by design (label fetched at ship time)", async () => {
    const provider = build([]);
    const result = await provider.getLabel("794123");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_found");
  });
});

describe("FedExProvider.track", () => {
  it("maps scan events to TrackingEvent shape", async () => {
    const provider = build([
      { kind: "oauth", token: "tok", expiresIn: 3600 },
      {
        kind: "ok",
        body: {
          output: {
            completeTrackResults: [
              {
                trackResults: [
                  {
                    scanEvents: [
                      {
                        date: "2026-06-01T10:00:00Z",
                        eventType: "PU",
                        eventDescription: "Picked up",
                        scanLocation: { city: "Mumbai" },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
    ]);
    const result = await provider.track("794123");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.events).toHaveLength(1);
      expect(result.events[0]?.status).toBe("PU");
      expect(result.events[0]?.location).toBe("Mumbai");
    }
  });
});
