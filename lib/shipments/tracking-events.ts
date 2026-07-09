/**
 * Pure helpers for the logistics tracking webhook flow — Plan P4.C046-047.
 *
 * Lives in its own module so the `applyTrackingEvents` server function
 * (in webhook-handler.ts) can stay thin glue while the interesting
 * logic — status normalisation + state-machine validation — is
 * unit-testable without a DB seam.
 */

import type { CarrierName } from "@/lib/integrations/logistics/types";

export type CanonicalShipmentStatus =
  | "packed"
  | "shipped"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "exception"
  | "cancelled";

export type TrackingEvent = {
  at: string;
  status: string;
  note?: string;
  location?: string;
};

export type CanonicalEvent = TrackingEvent & { canonical: CanonicalShipmentStatus };

/**
 * Map a carrier's raw status string to the haat-canonical
 * shipment_status enum value. Returns null when the carrier's status
 * isn't one we recognise — the webhook handler logs + ignores those
 * events rather than persisting the raw string.
 *
 * Sources for the per-carrier strings:
 *   • DHL:        typeCode values from MyDHL tracking API
 *   • FedEx:      eventType values from FedEx Ship/Tracking
 *   • Xindus:     status field on Xindus tracking events
 *   • IndiaPost:  status field on Pickrr aggregator events
 *
 * Carriers often share status names verbatim; the per-carrier
 * `switch` is still worth it because subtle semantics differ
 * (FedEx "OC" = "order created" ≠ DHL "PU" = "pickup complete").
 */
export function normaliseCarrierStatus(
  carrier: CarrierName,
  raw: string,
): CanonicalShipmentStatus | null {
  const k = raw.trim();
  if (!k) return null;
  switch (carrier) {
    case "dhl":
      return dhlStatus(k);
    case "fedex":
      return fedexStatus(k);
    case "xindus":
      return xindusStatus(k);
    case "indiapost":
      return indiaPostStatus(k);
    case "mock":
      return mockStatus(k);
  }
}

function dhlStatus(code: string): CanonicalShipmentStatus | null {
  // DHL Express typeCodes — the canonical lifecycle subset we care
  // about. The full list is broader (RG = registered, PL = planned, …)
  // and isn't actionable for the buyer surface.
  switch (code.toUpperCase()) {
    case "PU":
    case "PD":
      return "shipped"; // pickup = handed to DHL = in flight
    case "AR":
    case "DP":
      return "in_transit"; // arrived / departed at a hub
    case "WC":
      return "out_for_delivery";
    case "OK":
      return "delivered";
    case "EXC":
    case "FE":
      return "exception";
    case "CD":
      return "cancelled";
    default:
      return null;
  }
}

function fedexStatus(code: string): CanonicalShipmentStatus | null {
  switch (code.toUpperCase()) {
    case "PU":
    case "PX":
      return "shipped";
    case "IT":
    case "AR":
    case "DP":
    case "AF":
      return "in_transit";
    case "OD":
      return "out_for_delivery";
    case "DL":
      return "delivered";
    case "DE":
    case "EA":
      return "exception";
    case "CA":
      return "cancelled";
    default:
      return null;
  }
}

function xindusStatus(raw: string): CanonicalShipmentStatus | null {
  // Xindus uses snake-case canonical strings on its tracking webhook;
  // the mapping is mostly identity, just guarded so unknown values
  // don't slip through.
  switch (raw.toLowerCase()) {
    case "picked_up":
    case "shipped":
      return "shipped";
    case "in_transit":
    case "arrived_hub":
    case "departed_hub":
      return "in_transit";
    case "out_for_delivery":
      return "out_for_delivery";
    case "delivered":
      return "delivered";
    case "exception":
    case "delayed":
      return "exception";
    case "cancelled":
      return "cancelled";
    default:
      return null;
  }
}

function indiaPostStatus(raw: string): CanonicalShipmentStatus | null {
  // Pickrr aggregator surfaces a normalised set of statuses across the
  // carriers it fronts. Same pattern as Xindus.
  switch (raw.toLowerCase()) {
    case "picked_up":
    case "manifested":
      return "shipped";
    case "in_transit":
      return "in_transit";
    case "out_for_delivery":
      return "out_for_delivery";
    case "delivered":
      return "delivered";
    case "rto_initiated":
    case "delivery_failed":
      return "exception";
    case "cancelled":
      return "cancelled";
    default:
      return null;
  }
}

/**
 * Parse a string that is ALREADY a canonical status name (case-insensitive).
 * Used by the mock-carrier webhook path and by seller-driven manual advances,
 * where events are minted in canonical form rather than carrier codes.
 */
export function asCanonicalStatus(raw: string): CanonicalShipmentStatus | null {
  const lower = raw.trim().toLowerCase() as CanonicalShipmentStatus;
  const known: CanonicalShipmentStatus[] = [
    "packed",
    "shipped",
    "in_transit",
    "out_for_delivery",
    "delivered",
    "exception",
    "cancelled",
  ];
  return known.includes(lower) ? lower : null;
}

function mockStatus(raw: string): CanonicalShipmentStatus | null {
  // The mock carrier mirrors the canonical names verbatim — useful for
  // local + CI smoke tests where we POST canonical strings directly.
  return asCanonicalStatus(raw);
}

// ---------------------------------------------------------------------------
// State machine
// ---------------------------------------------------------------------------

const PROGRESS: Record<CanonicalShipmentStatus, number> = {
  packed: 1,
  shipped: 2,
  in_transit: 3,
  out_for_delivery: 4,
  delivered: 5,
  exception: 0, // terminal-ish; can come from any state, doesn't advance
  cancelled: 0, // ditto
};

/**
 * Decide whether a carrier-reported status should overwrite the
 * shipment's current canonical status.
 *
 * Rules:
 *   • exception + cancelled override anything that isn't delivered.
 *   • delivered is terminal — no override once set.
 *   • otherwise the new status must be at least as far along as the
 *     current one. Out-of-order events (carriers retry/buffer) don't
 *     regress progress.
 */
export function shouldAdvanceStatus(
  current: CanonicalShipmentStatus | "pending_pack",
  next: CanonicalShipmentStatus,
): boolean {
  if (current === "delivered") return false;
  // delivered has been handled above — current at this point is one of
  // the pre-delivery states (pending_pack, packed, shipped, in_transit,
  // out_for_delivery, exception, cancelled).
  if (next === "exception" || next === "cancelled") {
    // exception/cancelled can come from any active state, but not from
    // a terminal state (already exception/cancelled).
    return current !== "exception" && current !== "cancelled";
  }
  if (current === "pending_pack") return true;
  if (current === "exception" || current === "cancelled") return false; // terminal
  return PROGRESS[next] >= PROGRESS[current];
}

// ---------------------------------------------------------------------------
// Payload validation
// ---------------------------------------------------------------------------

export type ParsedWebhookPayload = {
  awb: string;
  events: TrackingEvent[];
};

export type ParseResult =
  | { ok: true; payload: ParsedWebhookPayload }
  | { ok: false; message: string };

export function parseWebhookPayload(raw: unknown): ParseResult {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: "Body must be a JSON object." };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.awb !== "string" || obj.awb.trim().length === 0) {
    return { ok: false, message: "Missing or invalid `awb`." };
  }
  if (!Array.isArray(obj.events) || obj.events.length === 0) {
    return { ok: false, message: "Missing or empty `events` array." };
  }
  const events: TrackingEvent[] = [];
  for (let i = 0; i < obj.events.length; i++) {
    const ev = obj.events[i];
    if (typeof ev !== "object" || ev === null) {
      return { ok: false, message: `events[${i}] must be an object.` };
    }
    const e = ev as Record<string, unknown>;
    if (typeof e.at !== "string")
      return { ok: false, message: `events[${i}].at must be a string.` };
    if (typeof e.status !== "string")
      return { ok: false, message: `events[${i}].status must be a string.` };
    events.push({
      at: e.at,
      status: e.status,
      note: typeof e.note === "string" ? e.note : undefined,
      location: typeof e.location === "string" ? e.location : undefined,
    });
  }
  return { ok: true, payload: { awb: obj.awb, events } };
}
