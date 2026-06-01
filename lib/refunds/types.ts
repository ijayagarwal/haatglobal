/**
 * Shared refund types — the enums match the `refund_*` pgEnums in
 * the schema so the union is unambiguous across the action / router
 * / UI surface. Keeping these in their own pure module means the
 * UI can import them without dragging Drizzle along.
 */

export type RefundReason =
  | "damaged_in_transit"
  | "wrong_item"
  | "not_as_described"
  | "never_arrived"
  | "other";

export const REFUND_REASONS: RefundReason[] = [
  "damaged_in_transit",
  "wrong_item",
  "not_as_described",
  "never_arrived",
  "other",
];

export const REFUND_REASON_LABELS: Record<RefundReason, string> = {
  damaged_in_transit: "Damaged in transit",
  wrong_item: "Wrong item",
  not_as_described: "Not as described",
  never_arrived: "Never arrived",
  other: "Something else",
};
