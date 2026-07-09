/**
 * Pure helpers used by the mark-packed action + the seller order
 * detail UI. Lives in its own module so unit tests don't drag
 * @/lib/db, @/lib/env, or any server-only deps.
 */

/**
 * Carriers a seller can pick when entering a tracking ID. Values are
 * stored verbatim in shipments.carrier; labels render via prettyCarrier.
 * Kept to couriers Indian export sellers actually hand parcels to —
 * "other" is the catch-all so an unusual courier never blocks packing.
 */
export const SELLER_CARRIERS = [
  "dhl",
  "fedex",
  "ups",
  "aramex",
  "indiapost",
  "delhivery",
  "bluedart",
  "dtdc",
  "other",
] as const;

export type SellerCarrier = (typeof SELLER_CARRIERS)[number];

export function isSellerCarrier(value: string): value is SellerCarrier {
  return (SELLER_CARRIERS as readonly string[]).includes(value);
}

export function prettyCarrier(carrier: string): string {
  switch (carrier) {
    case "dhl":
      return "DHL Express";
    case "fedex":
      return "FedEx";
    case "ups":
      return "UPS";
    case "aramex":
      return "Aramex";
    case "indiapost":
      return "India Post";
    case "delhivery":
      return "Delhivery";
    case "bluedart":
      return "Blue Dart";
    case "dtdc":
      return "DTDC";
    case "other":
      return "Courier";
    case "xindus":
      return "Xindus";
    case "mock":
      return "haat test carrier";
    default:
      return carrier;
  }
}

export type TrackingIdVerdict = { ok: true; awb: string } | { ok: false; message: string };

/**
 * Normalise + validate a seller-entered tracking ID (AWB). Deliberately
 * permissive on format — carriers vary wildly (10-digit DHL, 12–15 FedEx,
 * 13-char India Post EMS, alphanumeric Delhivery) — but strict enough to
 * catch obvious mistakes before the buyer gets emailed a junk number.
 */
export function validateTrackingId(raw: unknown): TrackingIdVerdict {
  if (typeof raw !== "string") {
    return { ok: false, message: "Enter the tracking ID from your courier receipt." };
  }
  // Collapse internal whitespace — carriers print AWBs grouped in blocks.
  const awb = raw.trim().replace(/\s+/g, "");
  if (awb.length === 0) {
    return { ok: false, message: "Enter the tracking ID from your courier receipt." };
  }
  if (awb.length < 6 || awb.length > 40) {
    return { ok: false, message: "Tracking IDs are 6–40 characters — check the courier receipt." };
  }
  if (!/^[A-Za-z0-9-]+$/.test(awb)) {
    return {
      ok: false,
      message: "Tracking IDs use only letters, numbers, and dashes — check for typos.",
    };
  }
  return { ok: true, awb: awb.toUpperCase() };
}
