/**
 * XindusLogisticsProvider unit tests — Plan P4.C035.
 *
 * Pure helpers (request/response mappers) + provider methods stubbed
 * at the fetch boundary. The full flow against real sandbox creds is
 * gated on the user wiring credentials per the runbook (when the
 * dedicated logistics runbook lands).
 */

import { describe, expect, it, vi } from "vitest";
import { MockLogisticsProvider } from "@/lib/integrations/logistics/mock";
import {
  mapXindusRate,
  XindusLogisticsProvider,
  xindusBookRequestBody,
  xindusRateRequestBody,
} from "@/lib/integrations/logistics/xindus";

const BASE = "https://api.test.example/xindus";
const KEY = "xindus_test_key";

function build(fetchImpl?: typeof fetch) {
  return new XindusLogisticsProvider({ apiKey: KEY, baseUrl: BASE, fetchImpl });
}

function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe("xindusRateRequestBody", () => {
  it("converts declaredValueInrMinor (paise) to rupees at the boundary", () => {
    const body = xindusRateRequestBody({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 500,
      declaredValueInrMinor: 240_00_00, // ₹24,000 in paise
    });
    expect(body.declared_value_inr).toBe(24_000); // rupees
    expect(body.weight_g).toBe(500);
    expect(body.to.country).toBe("US");
    expect(body.from.country).toBe("IN");
  });

  it("rounds fractional paise → rupee conversions", () => {
    const body = xindusRateRequestBody({
      fromCountry: "IN",
      toCountry: "GB",
      weightG: 1,
      declaredValueInrMinor: 199, // ₹1.99
    });
    expect(body.declared_value_inr).toBe(2); // rounded
  });
});

describe("xindusBookRequestBody", () => {
  it("nests pickup + destination + HS code", () => {
    const body = xindusBookRequestBody({
      orderId: "haat_order_1",
      pickupPincode: "221001",
      pickupCity: "Varanasi",
      toCountry: "US",
      toCity: "Brooklyn",
      toPostalCode: "11201",
      toFullName: "Buyer Name",
      weightG: 480,
      declaredValueInrMinor: 240_00_00,
      hsCode: "621410",
    });
    expect(body.order_id).toBe("haat_order_1");
    expect(body.pickup.pincode).toBe("221001");
    expect(body.to.recipient_name).toBe("Buyer Name");
    expect(body.hs_code).toBe("621410");
    expect(body.declared_value_inr).toBe(24_000);
  });
});

describe("mapXindusRate", () => {
  it("converts rupee response to paise + maps eta window", () => {
    const result = mapXindusRate({
      amount: { value: 1340, currency: "INR" },
      eta_business_days: { min: 5, max: 9 },
      service_level: "standard",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rate.amountInrMinor).toBe(1340_00);
      expect(result.rate.etaBusinessDays).toEqual([5, 9]);
      expect(result.rate.carrier).toBe("xindus");
      expect(result.rate.serviceLevel).toBe("standard");
    }
  });

  it("rejects non-INR responses (haat normalises to paise upstream)", () => {
    const result = mapXindusRate({
      amount: { value: 16, currency: "USD" },
      eta_business_days: { min: 5, max: 9 },
      service_level: "standard",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.miss.reason).toBe("provider_error");
  });
});

describe("XindusLogisticsProvider.getRate", () => {
  it("posts to /v1/rates with bearer token + returns the canonical rate", async () => {
    let calledUrl = "";
    let calledAuth: string | null = null;
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calledUrl = urlOf(input);
      calledAuth = (init?.headers as Record<string, string>)?.authorization ?? null;
      return new Response(
        JSON.stringify({
          amount: { value: 1340, currency: "INR" },
          eta_business_days: { min: 5, max: 9 },
          service_level: "standard",
        }),
        { status: 200 },
      );
    });
    const provider = build(fetchImpl);
    const result = await provider.getRate({
      fromCountry: "IN",
      toCountry: "US",
      weightG: 500,
      declaredValueInrMinor: 240_00_00,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rate.amountInrMinor).toBe(1340_00);
    expect(calledUrl).toContain("/v1/rates");
    expect(calledAuth).toBe(`Bearer ${KEY}`);
  });

  it("maps 422 to unsupported_country", async () => {
    const fetchImpl = vi.fn(async () => new Response("Unserved", { status: 422 }));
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

describe("XindusLogisticsProvider.bookShipment", () => {
  it("returns provider id + AWB + label on 200", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            id: "ship_xindus_1",
            awb: "XDS123ABC",
            label_url: "https://xindus.test/label.pdf",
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
      declaredValueInrMinor: 240_00_00,
      hsCode: "621410",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.providerShipmentId).toBe("ship_xindus_1");
      expect(result.awb).toBe("XDS123ABC");
      expect(result.carrier).toBe("xindus");
    }
  });

  it("maps 422 to unserviceable", async () => {
    const fetchImpl = vi.fn(async () => new Response("no service", { status: 422 }));
    const provider = build(fetchImpl);
    const result = await provider.bookShipment({
      orderId: "o1",
      pickupPincode: "221001",
      pickupCity: "Varanasi",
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

  it("maps 400 to invalid_input", async () => {
    const fetchImpl = vi.fn(async () => new Response("bad", { status: 400 }));
    const provider = build(fetchImpl);
    const result = await provider.bookShipment({
      orderId: "o1",
      pickupPincode: "x",
      pickupCity: "x",
      toCountry: "US",
      toCity: "x",
      toPostalCode: "x",
      toFullName: "x",
      weightG: 1,
      declaredValueInrMinor: 1,
      hsCode: "0000",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("invalid_input");
  });
});

describe("XindusLogisticsProvider.getLabel", () => {
  it("returns the label_url on success", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ label_url: "https://xindus.test/label.pdf" }), {
          status: 200,
        }),
    );
    const provider = build(fetchImpl);
    const result = await provider.getLabel("ship_x");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.labelUrl).toBe("https://xindus.test/label.pdf");
  });

  it("maps 410 to expired", async () => {
    const fetchImpl = vi.fn(async () => new Response("gone", { status: 410 }));
    const provider = build(fetchImpl);
    const result = await provider.getLabel("ship_x");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("expired");
  });

  it("maps 404 to not_found", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 404 }));
    const provider = build(fetchImpl);
    const result = await provider.getLabel("ship_x");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_found");
  });
});

describe("XindusLogisticsProvider.track", () => {
  it("maps tracking events to the canonical TrackingEvent shape", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            events: [
              {
                timestamp: "2026-06-01T10:00:00Z",
                status: "picked_up",
                description: "Pickup complete",
                location: "Mumbai",
              },
              { timestamp: "2026-06-02T08:00:00Z", status: "in_transit" },
            ],
          }),
          { status: 200 },
        ),
    );
    const provider = build(fetchImpl);
    const result = await provider.track("AWB123");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.events).toHaveLength(2);
      expect(result.events[0]?.at).toBe("2026-06-01T10:00:00Z");
      expect(result.events[0]?.note).toBe("Pickup complete");
    }
  });

  it("maps 404 to not_found", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 404 }));
    const provider = build(fetchImpl);
    const result = await provider.track("AWBNOPE");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_found");
  });
});

describe("MockLogisticsProvider booking surface", () => {
  it("books shipments for known destinations with a deterministic AWB shape", async () => {
    const mock = new MockLogisticsProvider();
    const result = await mock.bookShipment({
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
      expect(result.providerShipmentId.startsWith("ship_mock_")).toBe(true);
      expect(result.awb.startsWith("MOCK")).toBe(true);
      expect(result.carrier).toBe("mock");
    }
  });

  it("refuses unserviceable destinations", async () => {
    const mock = new MockLogisticsProvider();
    const result = await mock.bookShipment({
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

  it("getLabel rejects non-mock ids", async () => {
    const mock = new MockLogisticsProvider();
    const result = await mock.getLabel("ship_xindus_x");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("not_found");
  });

  it("track returns a synthetic 3-event timeline for any MOCK AWB", async () => {
    const mock = new MockLogisticsProvider();
    const result = await mock.track("MOCK123");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.events.length).toBe(3);
  });
});
