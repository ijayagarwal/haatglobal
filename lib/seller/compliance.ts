/**
 * Pure seller-compliance helpers — Plan P5.C076-079.
 *
 * The compliance wizard's checklist + the ERS multiplier read
 * from a Seller row + return derived state. No DB seam — the
 * server pages do their own loads + pass the row in.
 *
 * Five items per Build Spec §16.2:
 *   • IEC (Importer Exporter Code)         — verified at signup
 *   • GST (Goods + Services Tax)           — verified at signup
 *   • GST LUT (Letter of Undertaking)      — self-attested
 *   • AD Code (Authorized Dealer Code)     — captured + attested
 *   • FEMA-ready bank (INR-credit account) — self-attested
 *
 * IEC + GST come pre-verified from the signup KYC flow; the other
 * three are self-attested via mark-as-done because they live with
 * the seller's bank + the DGFT portal — haat can't verify them
 * automatically.
 */

import type { Seller } from "@/lib/db/schema";

export type ComplianceItemKey = "iec" | "gst" | "lut" | "ad_code" | "fema_bank";

export type ComplianceItem = {
  key: ComplianceItemKey;
  label: string;
  /** Short description rendered next to the checkbox. */
  description: string;
  /** True when the seller has completed this item. */
  met: boolean;
  /** True when the item is verified externally (IEC + GST). The
   *  seller can't mark these done from the wizard — they have to
   *  finish them in the signup flow. */
  externallyVerified: boolean;
  /** Public portal link the seller goes to fix this item. */
  guideUrl?: string;
};

export const COMPLIANCE_ITEM_KEYS: ComplianceItemKey[] = [
  "iec",
  "gst",
  "lut",
  "ad_code",
  "fema_bank",
];

export type ComplianceSnapshot = {
  items: ComplianceItem[];
  /** Number of items met (0-5). */
  metCount: number;
  /** Total items. */
  totalCount: number;
  /** Multiplier applied to product ERS — see complianceFactor for
   *  the 0.80 → 1.0 mapping. */
  factor: number;
  /** True when every checklist item is complete. */
  fullyCompliant: boolean;
};

/** Compute a 0.80 → 1.0 multiplier from how many items are met.
 *  Even a non-compliant seller's listings still surface (we don't
 *  zero ERS) — but their displayed score caps below 100, nudging
 *  them to tick items off. */
export function complianceFactor(metCount: number): number {
  if (metCount >= 5) return 1;
  if (metCount === 4) return 0.95;
  if (metCount === 3) return 0.9;
  if (metCount === 2) return 0.85;
  return 0.8; // 0 or 1 items
}

export function buildComplianceSnapshot(seller: Seller): ComplianceSnapshot {
  const items: ComplianceItem[] = [
    {
      key: "iec",
      label: "IEC code verified",
      description: "Importer Exporter Code from DGFT. Needed for any cross-border shipment.",
      met: seller.iecVerified,
      externallyVerified: true,
      guideUrl: "https://www.dgft.gov.in/CP/?opt=ieprofile-management",
    },
    {
      key: "gst",
      label: "GST registration verified",
      description:
        "Active GST number on file — required to invoice + claim zero-rated export refunds.",
      met: seller.gstVerified,
      externallyVerified: true,
      guideUrl: "https://www.gst.gov.in/",
    },
    {
      key: "lut",
      label: "LUT on file (zero-rated exports)",
      description:
        "Letter of Undertaking lets you export without paying IGST upfront. Annual filing.",
      met: seller.gstLutOnFile,
      externallyVerified: false,
      guideUrl: "https://www.gst.gov.in/",
    },
    {
      key: "ad_code",
      label: "AD Code from your bank",
      description:
        "Authorized Dealer Code ties your IEC to a specific bank branch for FEMA filings.",
      met: Boolean(seller.adCode && seller.adCode.length > 0),
      externallyVerified: false,
    },
    {
      key: "fema_bank",
      label: "FEMA-ready bank account",
      description:
        "Your bank can credit INR against incoming foreign-currency remittances + provide FIRC.",
      met: seller.bankFemaReady,
      externallyVerified: false,
    },
  ];

  const metCount = items.filter((i) => i.met).length;
  return {
    items,
    metCount,
    totalCount: items.length,
    factor: complianceFactor(metCount),
    fullyCompliant: metCount === items.length,
  };
}

/**
 * Compose the displayed ERS from a stored product score + the
 * seller's compliance snapshot. Multiplier rounds to the nearest
 * integer so the displayed value is always a clean number.
 */
export function composeDisplayedErs(productScore: number, snapshot: ComplianceSnapshot): number {
  return Math.round(productScore * snapshot.factor);
}
