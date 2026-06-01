/**
 * Shared types for the customs-doc generators (commercial invoice,
 * packing list, certificate of origin). Plan P4.C051-055.
 *
 * Each generator is a pure function that takes a fully resolved
 * `CustomsDocInput` and returns a Buffer (PDF bytes). DB resolution
 * + Storage upload live in lib/docs/store.ts so the generators stay
 * unit-testable without DB or supabase.
 */

export type CustomsDocInput = {
  orderNumber: string;
  placedAt: Date;
  /** Buyer-side ship-to snapshot from the order. */
  shipTo: {
    fullName: string;
    line1: string;
    line2?: string | null;
    city: string;
    region: string;
    postalCode: string;
    country: string;
  };
  /** Seller-side pickup snapshot. */
  shipFrom: {
    businessName: string;
    city: string;
    state: string;
    pincode: string;
    country: "IN";
    gstNumber?: string | null;
    iecCode?: string | null;
  };
  lines: Array<{
    titleSnapshot: string;
    qty: number;
    /** Net weight per unit in grams. */
    weightG: number;
    hsCode: string;
    /** Per-unit unit price in INR minor units (paise). */
    unitPriceInrMinor: number;
  }>;
  /** Currency totals are quoted on the commercial invoice in INR; the
   *  buyer-currency totals belong on the buyer receipt, not the
   *  customs doc. */
  totals: {
    subtotalInrMinor: number;
    shippingInrMinor: number;
    totalInrMinor: number;
  };
  /** Carrier label data for the packing list. */
  shipment: {
    carrier: string;
    awb: string | null;
    totalWeightG: number;
  };
};

export type GeneratedDoc = {
  /** Stable filename used in Supabase Storage. */
  filename: string;
  /** PDF bytes. */
  bytes: Buffer;
};
