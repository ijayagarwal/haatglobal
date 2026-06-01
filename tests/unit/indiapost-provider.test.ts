/**
 * IndiaPostProvider unit tests — Plan P4.C040.
 */

import { describe, expect, it, vi } from "vitest";
import {
  IndiaPostProvider,
  indiaPostRateRequestBody,
  indiaPostShipmentRequestBody,
  mapIndiaPostRate,
} from "@/lib/integrations/logistics/indiapost";

const BASE = "https://api.test.example/pickrr";
const KEY = "pickrr_test_key";

function build(fetchImpl?: typeof fetch) {
  return new IndiaPostProvider({ apiKey: KEY, baseUrl: BASE, fetchImpl });
}

function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe("indiaPostRateRequestBody", () => {
  it("passes weight in grams + converts declared value to rupees", () => {
    const body = indiaPostRateRequestBody({
      fromCountry: "IN",
      toCountry: "NP",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
    });
    expect(body.weight_g).toBe(480);
    expect(body.declared_value_inr).toBe(24_000);
    expect(body.to_country).toBe("NP");
  });
});

describe("indiaPostShipmentRequestBody", () => {
  it("nests pickup + destination + maps order id to order_ref", () => {
    const body = indiaPostShipmentRequestBody({
      orderId: "haat_order_1",
      pickupPincode: "221001",
      pickupCity: "Varanasi",
      toCountry: "NP",
      toCity: "Kathmandu",
      toPostalCode: "44600",
      toFullName: "Buyer",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
      hsCode: "621410",
    });
    expect(body.order_ref).toBe("haat_order_1");
    expect(body.pickup.pincode).toBe("221001");
    expect(body.to.country).toBe("NP");
    expect(body.hs_code).toBe("621410");
    expect(body.declared_value_inr).toBe(24_000);
  });
});

describe("mapIndiaPostRate", () => {
  it("converts rate to paise + maps eta window + service level", () => {
    const result = mapIndiaPostRate({
      rate_inr: 850,
      eta_days: { min: 7, max: 14 },
      service_level: "standard",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rate.amountInrMinor).toBe(850_00);
      expect(result.rate.etaBusinessDays).toEqual([7, 14]);
      expect(result.rate.carrier).toBe("indiapost");
      expect(result.rate.serviceLevel).toBe("standard");
    }
  });
});

describe("IndiaPostProvider.getRate", () => {
  it("sends X-API-Key header + posts to /api/rate", async () => {
    let calledUrl = "";
    let calledKey: string | null = null;
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calledUrl = urlOf(input);
      calledKey = (init?.headers as Record<string, string>)?.["X-API-Key"] ?? null;
      return new Response(
        JSON.stringify({
          rate_inr: 850,
          eta_days: { min: 7, max: 14 },
          service_level: "standard",
        }),
        { status: 200 },
      );
    });
    const provider = build(fetchImpl);
    const result = await provider.getRate({
      fromCountry: "IN",
      toCountry: "NP",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rate.amountInrMinor).toBe(850_00);
    expect(calledUrl).toContain("/api/rate");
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
});

describe("IndiaPostProvider.bookShipment", () => {
  it("returns shipment id + AWB + label URL on success", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            shipment_id: "ip_ship_1",
            awb: "IPNP123",
            label_url: "https://pickrr.test/label.pdf",
          }),
          { status: 200 },
        ),
    );
    const provider = build(fetchImpl);
    const result = await provider.bookShipment({
      orderId: "o1",
      pickupPincode: "221001",
      pickupCity: "Varanasi",
      toCountry: "NP",
      toCity: "Kathmandu",
      toPostalCode: "44600",
      toFullName: "Buyer",
      weightG: 480,
      declaredValueInrMinor: 24_000_00,
      hsCode: "621410",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.providerShipmentId).toBe("ip_ship_1");
      expect(result.awb).toBe("IPNP123");
      expect(result.carrier).toBe("indiapost");
    }
  });

  it("maps 400 to invalid_input", async () => {
    const fetchImpl = vi.fn(async () => new Response("bad", { status: 400 }));
    const provider = build(fetchImpl);
    const result = await provider.bookShipment({
      orderId: "o1",
      pickupPincode: "x",
      pickupCity: "x",
      toCountry: "NP",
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

describe("IndiaPostProvider.getLabel", () => {
  it("returns label URL on 200", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ label_url: "https://pickrr.test/label.pdf" }), {
          status: 200,
        }),
    );
    const provider = build(fetchImpl);
    const result = await provider.getLabel("ip_ship_1");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.labelUrl).toBe("https://pickrr.test/label.pdf");
  });

  it("maps 410 to expired", async () => {
    const fetchImpl = vi.fn(async () => new Response("gone", { status: 410 }));
    const provider = build(fetchImpl);
    const result = await provider.getLabel("ip_ship_1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("expired");
  });
});

describe("IndiaPostProvider.track", () => {
  it("maps events", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            events: [
              {
                timestamp: "2026-06-01T10:00:00Z",
                status: "picked_up",
                description: "Pickup complete",
                location: "Varanasi",
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const provider = build(fetchImpl);
    const result = await provider.track("IPNP123");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.events).toHaveLength(1);
      expect(result.events[0]?.note).toBe("Pickup complete");
    }
  });
});
