/**
 * RFQ form vocabulary — Plan P5.C022-024.
 *
 * Closed lists for the chip pickers + dropdowns. Sellers + the
 * matcher both read these so adding an option means updating one
 * place + one place only.
 *
 * Pure module so the wizard's client form, the submit action, and
 * the matcher can share without server-only baggage.
 */

export const RFQ_MATERIALS = [
  "cotton",
  "silk",
  "wool",
  "linen",
  "jute",
  "khadi",
  "leather",
  "brass",
  "copper",
  "wood",
  "marble",
  "terracotta",
  "ceramic",
  "stone",
  "paper",
  "bamboo",
  "rattan",
  "other",
] as const;

export const RFQ_CERTIFICATIONS = [
  "ISO 9001",
  "FSSAI",
  "APEDA",
  "BIS",
  "Fair Trade",
  "Organic",
  "OEKO-TEX",
  "GOTS",
  "GMP",
  "Halal",
] as const;

export const RFQ_PAYMENT_TERMS = [
  { value: "LC", label: "Letter of Credit (LC)" },
  { value: "TT_30_70", label: "30% advance / 70% pre-shipment" },
  { value: "TT_50_50", label: "50% advance / 50% pre-shipment" },
  { value: "NET30", label: "NET 30" },
  { value: "NET60", label: "NET 60" },
] as const;

export type RfqPaymentTerm = (typeof RFQ_PAYMENT_TERMS)[number]["value"];
export type RfqMaterial = (typeof RFQ_MATERIALS)[number];
export type RfqCertification = (typeof RFQ_CERTIFICATIONS)[number];

/** Top destinations the form's country dropdown lists. Manual
 *  text-entry handles long-tail destinations — sellers see the
 *  ISO-2 string. */
export const RFQ_COMMON_DESTINATIONS: Array<[string, string]> = [
  ["US", "United States"],
  ["GB", "United Kingdom"],
  ["DE", "Germany"],
  ["FR", "France"],
  ["AE", "United Arab Emirates"],
  ["SG", "Singapore"],
  ["CA", "Canada"],
  ["AU", "Australia"],
  ["JP", "Japan"],
  ["NL", "Netherlands"],
  ["ES", "Spain"],
  ["IT", "Italy"],
];

/** Pick the quantity-band slug from a raw integer. Same buckets as
 *  the B2B onboarding wizard so the matcher can compare like-for-like. */
export function quantityBandFor(qty: number): "small" | "medium" | "large" | "container" {
  if (qty <= 100) return "small";
  if (qty <= 1_000) return "medium";
  if (qty <= 10_000) return "large";
  return "container";
}

/** Default RFQ open-window — Build Spec §9.2 closes-at = createdAt + 48h. */
export const RFQ_OPEN_WINDOW_HOURS = 48;
