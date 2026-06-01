/**
 * Pure tracking-event helpers — Plan P4.C050.
 *
 * Covers:
 *   • normaliseCarrierStatus per carrier (the big switch table)
 *   • shouldAdvanceStatus state-machine rules (no regressions,
 *     delivered is terminal, exception/cancelled overrides)
 *   • parseWebhookPayload validates malformed bodies cleanly
 */

import { describe, expect, it } from "vitest";
import {
  normaliseCarrierStatus,
  parseWebhookPayload,
  shouldAdvanceStatus,
} from "@/lib/shipments/tracking-events";

describe("normaliseCarrierStatus", () => {
  describe("dhl", () => {
    it("maps pickup codes to shipped", () => {
      expect(normaliseCarrierStatus("dhl", "PU")).toBe("shipped");
      expect(normaliseCarrierStatus("dhl", "PD")).toBe("shipped");
    });

    it("maps hub stops (AR, DP) to in_transit", () => {
      expect(normaliseCarrierStatus("dhl", "AR")).toBe("in_transit");
      expect(normaliseCarrierStatus("dhl", "DP")).toBe("in_transit");
    });

    it("maps OK to delivered, WC to out_for_delivery", () => {
      expect(normaliseCarrierStatus("dhl", "OK")).toBe("delivered");
      expect(normaliseCarrierStatus("dhl", "WC")).toBe("out_for_delivery");
    });

    it("maps EXC/FE to exception", () => {
      expect(normaliseCarrierStatus("dhl", "EXC")).toBe("exception");
      expect(normaliseCarrierStatus("dhl", "FE")).toBe("exception");
    });

    it("returns null for unknown codes", () => {
      expect(normaliseCarrierStatus("dhl", "ZZZ")).toBeNull();
      expect(normaliseCarrierStatus("dhl", "")).toBeNull();
    });
  });

  describe("fedex", () => {
    it("maps DL to delivered, OD to out_for_delivery", () => {
      expect(normaliseCarrierStatus("fedex", "DL")).toBe("delivered");
      expect(normaliseCarrierStatus("fedex", "OD")).toBe("out_for_delivery");
    });

    it("maps IT/AR/DP/AF to in_transit", () => {
      expect(normaliseCarrierStatus("fedex", "IT")).toBe("in_transit");
      expect(normaliseCarrierStatus("fedex", "AF")).toBe("in_transit");
    });

    it("maps DE/EA to exception, CA to cancelled", () => {
      expect(normaliseCarrierStatus("fedex", "DE")).toBe("exception");
      expect(normaliseCarrierStatus("fedex", "CA")).toBe("cancelled");
    });
  });

  describe("xindus", () => {
    it("accepts snake_case canonical values", () => {
      expect(normaliseCarrierStatus("xindus", "picked_up")).toBe("shipped");
      expect(normaliseCarrierStatus("xindus", "in_transit")).toBe("in_transit");
      expect(normaliseCarrierStatus("xindus", "delivered")).toBe("delivered");
    });

    it("is case-insensitive for the raw status", () => {
      expect(normaliseCarrierStatus("xindus", "DELIVERED")).toBe("delivered");
    });

    it("rejects unknown statuses", () => {
      expect(normaliseCarrierStatus("xindus", "wandering")).toBeNull();
    });
  });

  describe("indiapost (Pickrr)", () => {
    it("maps manifested to shipped", () => {
      expect(normaliseCarrierStatus("indiapost", "manifested")).toBe("shipped");
    });

    it("maps rto_initiated + delivery_failed to exception", () => {
      expect(normaliseCarrierStatus("indiapost", "rto_initiated")).toBe("exception");
      expect(normaliseCarrierStatus("indiapost", "delivery_failed")).toBe("exception");
    });
  });

  describe("mock", () => {
    it("accepts canonical status names verbatim", () => {
      expect(normaliseCarrierStatus("mock", "shipped")).toBe("shipped");
      expect(normaliseCarrierStatus("mock", "delivered")).toBe("delivered");
      expect(normaliseCarrierStatus("mock", "exception")).toBe("exception");
    });

    it("rejects non-canonical input", () => {
      expect(normaliseCarrierStatus("mock", "totally_made_up")).toBeNull();
    });
  });
});

describe("shouldAdvanceStatus", () => {
  it("allows forward progression: pending_pack → shipped", () => {
    expect(shouldAdvanceStatus("pending_pack", "shipped")).toBe(true);
  });

  it("allows shipped → in_transit → delivered", () => {
    expect(shouldAdvanceStatus("shipped", "in_transit")).toBe(true);
    expect(shouldAdvanceStatus("in_transit", "delivered")).toBe(true);
  });

  it("refuses regression (in_transit → shipped is a no-op)", () => {
    expect(shouldAdvanceStatus("in_transit", "shipped")).toBe(false);
  });

  it("treats same-state as a no-op (idempotent)", () => {
    expect(shouldAdvanceStatus("shipped", "shipped")).toBe(true);
    // Note: this is a tied-progress check that returns true, the
    // handler then dedupes on (at, status) so it doesn't actually
    // re-write. The state machine only refuses BACKWARDS moves.
  });

  it("delivered is terminal — refuses any further transition", () => {
    expect(shouldAdvanceStatus("delivered", "in_transit")).toBe(false);
    expect(shouldAdvanceStatus("delivered", "exception")).toBe(false);
    expect(shouldAdvanceStatus("delivered", "delivered")).toBe(false);
  });

  it("exception can come from any active state", () => {
    expect(shouldAdvanceStatus("pending_pack", "exception")).toBe(true);
    expect(shouldAdvanceStatus("in_transit", "exception")).toBe(true);
  });

  it("cancelled can come from any active state", () => {
    expect(shouldAdvanceStatus("shipped", "cancelled")).toBe(true);
  });

  it("exception/cancelled are themselves terminal — no further advance", () => {
    expect(shouldAdvanceStatus("exception", "delivered")).toBe(false);
    expect(shouldAdvanceStatus("cancelled", "shipped")).toBe(false);
  });
});

describe("parseWebhookPayload", () => {
  it("accepts a well-formed payload", () => {
    const result = parseWebhookPayload({
      awb: "DHL123",
      events: [
        { at: "2026-06-01T10:00:00Z", status: "PU", note: "Pickup", location: "Mumbai" },
        { at: "2026-06-02T08:00:00Z", status: "AR" },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.awb).toBe("DHL123");
      expect(result.payload.events).toHaveLength(2);
      expect(result.payload.events[0]?.location).toBe("Mumbai");
    }
  });

  it("rejects null or non-object bodies", () => {
    expect(parseWebhookPayload(null).ok).toBe(false);
    expect(parseWebhookPayload("a string").ok).toBe(false);
    expect(parseWebhookPayload(42).ok).toBe(false);
  });

  it("rejects missing or non-string awb", () => {
    const r = parseWebhookPayload({ events: [{ at: "x", status: "y" }] });
    expect(r.ok).toBe(false);
  });

  it("rejects empty events array", () => {
    const r = parseWebhookPayload({ awb: "x", events: [] });
    expect(r.ok).toBe(false);
  });

  it("rejects events with missing at/status", () => {
    const r1 = parseWebhookPayload({
      awb: "x",
      events: [{ status: "OK" }],
    });
    expect(r1.ok).toBe(false);
    const r2 = parseWebhookPayload({
      awb: "x",
      events: [{ at: "2026-06-01T10:00:00Z" }],
    });
    expect(r2.ok).toBe(false);
  });

  it("ignores extra fields on events (forward-compat)", () => {
    const r = parseWebhookPayload({
      awb: "x",
      events: [
        {
          at: "2026-06-01T10:00:00Z",
          status: "OK",
          carrierPrivate: { courierUnit: 42 },
        },
      ],
    });
    expect(r.ok).toBe(true);
  });
});
