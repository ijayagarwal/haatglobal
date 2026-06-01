/**
 * MultiCarrierRouter unit tests — Plan P4.C040.
 *
 * Each fake provider returns a canned rate (or throws) so we can
 * assert the router's parallel fan-out + cheapest-valid pick + the
 * structured comparison log.
 */

import { describe, expect, it } from "vitest";
import { MultiCarrierRouter } from "@/lib/integrations/logistics/multi-carrier";
import type {
  BookShipmentInput,
  BookShipmentResult,
  CarrierName,
  LabelResult,
  LogisticsProvider,
  LogisticsRateInput,
  LogisticsRateResult,
  ProviderName,
  TrackResult,
} from "@/lib/integrations/logistics/types";

function fakeProvider(opts: {
  name: CarrierName;
  rate?: LogisticsRateResult;
  throwsOnRate?: boolean;
}): LogisticsProvider {
  return {
    name: opts.name as ProviderName,
    supportedQuoteCurrencies: ["INR"],
    async getRate(_input: LogisticsRateInput): Promise<LogisticsRateResult> {
      if (opts.throwsOnRate) throw new Error("provider blew up");
      return (
        opts.rate ?? {
          ok: false,
          miss: { reason: "provider_error", message: "no rate canned" },
        }
      );
    },
    async bookShipment(_input: BookShipmentInput): Promise<BookShipmentResult> {
      return {
        ok: true,
        providerShipmentId: `ship_${opts.name}`,
        awb: `AWB_${opts.name}`,
        labelUrl: `https://${opts.name}.test/label.pdf`,
        carrier: opts.name,
      };
    },
    async getLabel(_id: string): Promise<LabelResult> {
      return { ok: true, labelUrl: `https://${opts.name}.test/label.pdf` };
    },
    async track(_awb: string): Promise<TrackResult> {
      return { ok: true, events: [] };
    },
  };
}

const RATE_INPUT: LogisticsRateInput = {
  fromCountry: "IN",
  toCountry: "US",
  weightG: 500,
  declaredValueInrMinor: 24_000_00,
};

function rate(carrier: CarrierName, amountInrMinor: number): LogisticsRateResult {
  return {
    ok: true,
    rate: {
      amountInrMinor,
      etaBusinessDays: [5, 9],
      carrier,
      serviceLevel: "standard",
    },
  };
}

describe("MultiCarrierRouter constructor", () => {
  it("throws when given zero providers", () => {
    expect(() => new MultiCarrierRouter([])).toThrow();
  });

  it("identifies as 'multi' on the provider seam", () => {
    const router = new MultiCarrierRouter([fakeProvider({ name: "mock" })]);
    expect(router.name).toBe("multi");
  });
});

describe("MultiCarrierRouter.getRate", () => {
  it("picks the cheapest valid quote", async () => {
    const router = new MultiCarrierRouter([
      fakeProvider({ name: "dhl", rate: rate("dhl", 3000_00) }),
      fakeProvider({ name: "xindus", rate: rate("xindus", 1340_00) }),
      fakeProvider({ name: "fedex", rate: rate("fedex", 2200_00) }),
    ]);
    const result = await router.getRate(RATE_INPUT);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rate.carrier).toBe("xindus");
      expect(result.rate.amountInrMinor).toBe(1340_00);
    }
  });

  it("absorbs errors from one provider + still picks from the rest", async () => {
    const router = new MultiCarrierRouter([
      fakeProvider({ name: "dhl", throwsOnRate: true }),
      fakeProvider({ name: "xindus", rate: rate("xindus", 1340_00) }),
    ]);
    const result = await router.getRate(RATE_INPUT);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rate.carrier).toBe("xindus");
  });

  it("skips miss results + picks the only valid quote", async () => {
    const router = new MultiCarrierRouter([
      fakeProvider({
        name: "fedex",
        rate: {
          ok: false,
          miss: { reason: "unsupported_country", message: "no service" },
        },
      }),
      fakeProvider({ name: "indiapost", rate: rate("indiapost", 850_00) }),
    ]);
    const result = await router.getRate(RATE_INPUT);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rate.carrier).toBe("indiapost");
  });

  it("returns the first miss when every provider misses", async () => {
    const router = new MultiCarrierRouter([
      fakeProvider({
        name: "dhl",
        rate: {
          ok: false,
          miss: { reason: "unsupported_country", message: "DHL no service" },
        },
      }),
      fakeProvider({
        name: "fedex",
        rate: {
          ok: false,
          miss: { reason: "provider_error", message: "fedex down" },
        },
      }),
    ]);
    const result = await router.getRate(RATE_INPUT);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.miss.reason).toBe("unsupported_country");
      expect(result.miss.message).toBe("DHL no service");
    }
  });

  it("returns provider_error when every provider throws", async () => {
    const router = new MultiCarrierRouter([
      fakeProvider({ name: "dhl", throwsOnRate: true }),
      fakeProvider({ name: "fedex", throwsOnRate: true }),
    ]);
    const result = await router.getRate(RATE_INPUT);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.miss.reason).toBe("provider_error");
  });

  it("returns the only quote when one provider responds", async () => {
    const router = new MultiCarrierRouter([
      fakeProvider({ name: "dhl", rate: rate("dhl", 3000_00) }),
    ]);
    const result = await router.getRate(RATE_INPUT);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.rate.amountInrMinor).toBe(3000_00);
  });
});

describe("MultiCarrierRouter.carrierByName", () => {
  it("returns the matching provider", () => {
    const dhl = fakeProvider({ name: "dhl" });
    const xindus = fakeProvider({ name: "xindus" });
    const router = new MultiCarrierRouter([dhl, xindus]);
    expect(router.carrierByName("dhl")).toBe(dhl);
    expect(router.carrierByName("xindus")).toBe(xindus);
  });

  it("returns null for unknown carriers", () => {
    const router = new MultiCarrierRouter([fakeProvider({ name: "dhl" })]);
    expect(router.carrierByName("fedex")).toBeNull();
  });
});

describe("MultiCarrierRouter shipment-ops fallback", () => {
  it("bookShipment delegates to the first provider when called directly", async () => {
    const router = new MultiCarrierRouter([
      fakeProvider({ name: "xindus" }),
      fakeProvider({ name: "dhl" }),
    ]);
    const result = await router.bookShipment({
      orderId: "o1",
      pickupPincode: "221001",
      pickupCity: "Varanasi",
      toCountry: "US",
      toCity: "Brooklyn",
      toPostalCode: "11201",
      toFullName: "Buyer",
      weightG: 500,
      declaredValueInrMinor: 24_000_00,
      hsCode: "621410",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.carrier).toBe("xindus");
  });
});
