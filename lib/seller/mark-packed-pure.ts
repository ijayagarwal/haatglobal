/**
 * Pure formatters used by the mark-packed action + the seller order
 * detail UI. Lives in its own module so unit tests don't drag
 * @/lib/db, @/lib/env, or any server-only deps.
 */

export type BookingFailureReason = "invalid_input" | "unserviceable" | "provider_error";

export function bookingErrorMessage(reason: BookingFailureReason, raw: string): string {
  switch (reason) {
    case "invalid_input":
      return "Address details look off to the carrier — please double-check buyer pincode + country.";
    case "unserviceable":
      return "No carrier serves this destination right now. We've logged it for ops to widen the lane.";
    case "provider_error":
      return `Carrier didn't accept the booking: ${raw}. Try again, or contact support.`;
  }
}

export function prettyCarrier(carrier: string): string {
  switch (carrier) {
    case "dhl":
      return "DHL Express";
    case "fedex":
      return "FedEx";
    case "indiapost":
      return "India Post";
    case "xindus":
      return "Xindus";
    case "mock":
      return "haat test carrier";
    default:
      return carrier;
  }
}
