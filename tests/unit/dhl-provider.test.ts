/**
 * DhlExpressProvider unit tests — Plan P4.C040.
 *
 * Pure helpers + fetch-boundary stubs. The full flow against real
 * DHL sandbox credentials is gated on the user wiring keys per the
 * runbook.
 */

import { describe, expect, it, vi } from "vitest";
import {
  DhlExpressProvider,
  dhlRateRequestBody,
  dhlShipmentRequestBody,
  mapDhlRate,
} from "@/lib/integrations/logistics/dhl";

const BASE = "https://api.test.example/dhl";
const KEY = "dhl_test_key";
const ACCOUNT = "111222333";

function build(fetchImpl?: typeof fetch) {
  return new DhlExpressProvider({
    apiKey: KEY,
    baseUrl: BASE,
    accountNumber: ACCOUNT,
    fetchImpl,
  });
}

function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe("dhlRateRequestBody", () => {
  it("converts grams to kg with one-decimal precision", () => {
    const body = dhlRateRequestBody({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
      accountNumber: ACCOUNT,
    });
    expect(body.packages[0]?.weight).toBe(0.5);
    expect(body.customerDetails.receiverDetails.countryCode).toBe("US");
    expect(body.accounts[0]?.number).toBe(ACCOUNT);
  });

  it("rounds 1g → 0.0 kg (DHL minimum dimensional weight handles this upstream)", () => {
    const body = dhlRateRequestBody({
      fromCountry: "IN",
      toCountry: "GB",
      weightG: 1,
      declaredValueInrMinor: 100,
      accountNumber: ACCOUNT,
    });
    expect(body.packages[0]?.weight).toBe(0);
  });
});

describe("dhlShipmentRequestBody", () => {
  it("converts declared value to rupees + sets DAP incoterm", () => {
    const body = dhlShipmentRequestBody({
      orderId: "o1",
      pickupPincode: "221001",
      pickupCity: "Varanasi",
      toCountry: "US",
      toCity: "Brooklyn",
      toPostalCode: "11201",
      toFullName: "Buyer Name",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
      hsCode: "621410",
      accountNumber: ACCOUNT,
    });
    expect(body.content.declaredValue).toBe(24_000);
    expect(body.content.incoterm).toBe("DAP");
    expect(body.content.description).toBe("HS 621410");
    expect(body.customerDetails.receiverDetails.contactInformation.fullName).toBe("Buyer Name");
  });
});

describe("mapDhlRate", () => {
  it("picks the cheapest INR-priced product", () => {
    const result = mapDhlRate({
      products: [
        {
          productName: "Express Worldwide",
          totalPrice: [{ price: 2400, currencyType: "BILLC", priceCurrency: "INR" }],
          deliveryCapabilities: { totalTransitDays: 3 },
        },
        {
          productName: "Economy Select",
          totalPrice: [{ price: 1200, currencyType: "BILLC", priceCurrency: "INR" }],
          deliveryCapabilities: { totalTransitDays: 9 },
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rate.amountInrMinor).toBe(1200_00);
      expect(result.rate.serviceLevel).toBe("standard");
      expect(result.rate.etaBusinessDays).toEqual([8, 10]);
    }
  });

  it("rejects lanes without an INR price", () => {
    const result = mapDhlRate({
      products: [
        {
          productName: "Express Worldwide",
          totalPrice: [{ price: 30, currencyType: "BILLC", priceCurrency: "USD" }],
          deliveryCapabilities: { totalTransitDays: 3 },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.miss.reason).toBe("provider_error");
  });

  it("marks express service level when product name contains 'express'", () => {
    const result = mapDhlRate({
      products: [
        {
          productName: "Express Worldwide",
          totalPrice: [{ price: 2400, currencyType: "BILLC", priceCurrency: "INR" }],
          deliveryCapabilities: { totalTransitDays: 3 },
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rate.serviceLevel).toBe("express");
  });
});

describe("DhlExpressProvider.getRate", () => {
  it("sends DHL-API-Key header + posts to /rates", async () => {
    let calledUrl = "";
    let calledKey: string | null = null;
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calledUrl = urlOf(input);
      calledKey = (init?.headers as Record<string, string>)?.["DHL-API-Key"] ?? null;
      return new Response(
        JSON.stringify({
          products: [
            {
              productName: "Express Worldwide",
              totalPrice: [{ price: 2400, currencyType: "BILLC", priceCurrency: "INR" }],
              deliveryCapabilities: { totalTransitDays: 3 },
            },
          ],
        }),
        { status: 200 },
      );
    });
    const provider = build(fetchImpl);
    const result = await provider.getRate({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 500,
      declaredValueInrMinor: 24_000_00,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rate.amountInrMinor).toBe(2400_00);
    expect(calledUrl).toContain("/rates");
    expect(calledKey).toBe(KEY);
  });

  it("maps 422 to unsupported_country", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 422 }));
    const provider = build(fetchImpl);
    const result = await provider.getRate({
      fromCountry: "IN",
      toCountry: "AQ",
      weightG: 1,
      declaredValueInrMinor: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.miss.reason).toBe("unsupported_country");
  });

  it("maps generic non-2xx to provider_error", async () => {
    const fetchImpl = vi.fn(async () => new Response("oops", { status: 500 }));
    const provider = build(fetchImpl);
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

describe("DhlExpressProvider.bookShipment", () => {
  it("returns AWB + label URL on success", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            shipmentTrackingNumber: "DHL123ABC",
            documents: [{ imageFormat: "PDF", url: "https://dhl.test/label.pdf" }],
          }),
          { status: 200 },
        ),
    );
    const provider = build(fetchImpl);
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
      expect(result.awb).toBe("DHL123ABC");
      expect(result.labelUrl).toBe("https://dhl.test/label.pdf");
      expect(result.carrier).toBe("dhl");
    }
  });

  it("maps 422 to unserviceable", async () => {
    const fetchImpl = vi.fn(async () => new Response("no service", { status: 422 }));
    const provider = build(fetchImpl);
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

describe("DhlExpressProvider.getLabel", () => {
  it("returns label URL on 200", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ documents: [{ url: "https://dhl.test/label.pdf" }] }), {
          status: 200,
        }),
    );
    const provider = build(fetchImpl);
    const result = await provider.getLabel("DHL123");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.labelUrl).toBe("https://dhl.test/label.pdf");
  });

  it("maps 404 to not_found", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 404 }));
    const provider = build(fetchImpl);
    const result = await provider.getLabel("DHL123");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_found");
  });

  it("maps missing URL in body to expired", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ documents: [{}] }), { status: 200 }),
    );
    const provider = build(fetchImpl);
    const result = await provider.getLabel("DHL123");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("expired");
  });
});

describe("DhlExpressProvider.track", () => {
  it("maps event timestamps + type codes", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            shipments: [
              {
                events: [
                  {
                    timestamp: "2026-06-01T10:00:00Z",
                    typeCode: "PU",
                    description: "Pickup",
                    location: { address: { addressLocality: "Mumbai" } },
                  },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const provider = build(fetchImpl);
    const result = await provider.track("DHL123");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.events).toHaveLength(1);
      expect(result.events[0]?.status).toBe("PU");
      expect(result.events[0]?.location).toBe("Mumbai");
    }
  });

  it("maps 404 to not_found", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 404 }));
    const provider = build(fetchImpl);
    const result = await provider.track("DHL_NOPE");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_found");
  });
});
