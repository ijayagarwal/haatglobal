/**
 * Pure mapping from a shipment's current status → a 7-step buyer-facing
 * timeline (Spec §B-05). Each step has a state used to colour the dot
 * + the line beneath it:
 *
 *   `done`     — step completed (ink dot, ink line filled)
 *   `current`  — step in progress (madder ring, ink line above)
 *   `upcoming` — step not yet reached (stone outline dot, stone line)
 *   `skipped`  — step that doesn't apply to this shipment (e.g. customs
 *                on a domestic shipment; we don't have domestic yet but
 *                the state exists so the timeline reads honest in all
 *                cases later)
 *
 * Steps:
 *   0 Placed
 *   1 Packed
 *   2 Shipped
 *   3 In transit
 *   4 Customs            — passive informational; rendered as
 *                          `upcoming` while In transit, then `done`
 *                          once Out for delivery is reached. Real
 *                          carrier-webhook customs events override
 *                          this in Phase 4.
 *   5 Out for delivery
 *   6 Delivered
 *
 * The exception + cancelled statuses don't surface as steps — the page
 * renders a separate amber/madder banner above the timeline.
 */

export type ShipmentStatus =
  | "pending_pack"
  | "packed"
  | "shipped"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "exception"
  | "cancelled";

export type TimelineStepState = "done" | "current" | "upcoming" | "skipped";

export type TimelineStep = {
  key:
    | "placed"
    | "packed"
    | "shipped"
    | "in_transit"
    | "customs"
    | "out_for_delivery"
    | "delivered";
  label: string;
  state: TimelineStepState;
};

const STEP_LABELS: Record<TimelineStep["key"], string> = {
  placed: "Placed",
  packed: "Packed",
  shipped: "Shipped",
  in_transit: "In transit",
  customs: "Customs",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
};

const STEP_ORDER: TimelineStep["key"][] = [
  "placed",
  "packed",
  "shipped",
  "in_transit",
  "customs",
  "out_for_delivery",
  "delivered",
];

/**
 * `currentIndex` — the highest step the shipment has reached:
 *   pending_pack    → 0 (Placed)
 *   packed          → 1
 *   shipped         → 2
 *   in_transit      → 3
 *   out_for_delivery→ 5  (skips customs; we treat customs as informational)
 *   delivered       → 6
 *   exception/canc  → mapped from the last meaningful status; the page
 *                     adds its own banner above the timeline
 */
export function currentStepIndex(status: ShipmentStatus): number {
  switch (status) {
    case "pending_pack":
      return 0;
    case "packed":
      return 1;
    case "shipped":
      return 2;
    case "in_transit":
      return 3;
    case "out_for_delivery":
      return 5;
    case "delivered":
      // Past the last index — every step renders as `done` (no
      // "currently delivering" — it's already arrived).
      return 7;
    case "exception":
    case "cancelled":
      return 0;
  }
}

export function buildTimeline(status: ShipmentStatus): TimelineStep[] {
  const current = currentStepIndex(status);
  return STEP_ORDER.map((key, idx) => ({
    key,
    label: STEP_LABELS[key],
    state: stateFor(idx, current, key),
  }));
}

function stateFor(idx: number, current: number, key: TimelineStep["key"]): TimelineStepState {
  // Customs is a special case: it's `done` only when we've moved past
  // In transit (out_for_delivery or delivered); otherwise `upcoming`.
  if (key === "customs") {
    if (current >= 5) return "done";
    return "upcoming";
  }
  if (idx < current) return "done";
  if (idx === current) return "current";
  return "upcoming";
}
