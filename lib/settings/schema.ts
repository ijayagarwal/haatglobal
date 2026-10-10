/**
 * Platform settings — shapes, bounds and defaults. Pure (no DB, no env), so
 * it is unit-tested directly and client components can render the defaults.
 *
 * Every number a business decision can change lives here with a hard bound,
 * so an admin typo ("250000" for 25%) is rejected at save time instead of
 * quietly repricing the catalogue. BUSINESS-DECISIONS.md §1 mirrors these
 * defaults; change both together.
 *
 * Money is integer minor units (paise) and rates are basis points
 * (100 bps = 1%), the same conventions as the rest of the codebase.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Pricing
// ---------------------------------------------------------------------------

export const pricingSettingsSchema = z.object({
  /**
   * haat's margin added on top of the seller's price to make the buyer's
   * list price. 2500 bps = 25%: a seller asking ₹1,000 is listed at ₹1,250.
   * The seller is paid their own price in full; this margin funds payments,
   * marketing, buyer protection and ambassador commissions.
   */
  markupBps: z.number().int().min(0).max(10_000),
});
export type PricingSettings = z.infer<typeof pricingSettingsSchema>;
export const DEFAULT_PRICING: PricingSettings = { markupBps: 2500 };

// ---------------------------------------------------------------------------
// Ambassadors (affiliate + resale)
// ---------------------------------------------------------------------------

export const ambassadorSettingsSchema = z.object({
  /** Master switch: when off, links still resolve but no new earnings accrue. */
  enabled: z.boolean(),
  /**
   * Commission on the SELLER'S price of every piece sold through an
   * ambassador's link. 1500 bps = 15% — paid out of haat's 25% margin, so
   * it can never exceed the markup (enforced when saving).
   */
  commissionBps: z.number().int().min(0).max(5_000),
  /** How long a click keeps attributing purchases to the ambassador. */
  cookieDays: z.number().int().min(1).max(90),
  /** Smallest approved balance paid out, INR paise. */
  minPayoutInrMinor: z.number().int().min(0).max(10_000_000),
  /**
   * Ceiling on a reseller's margin over the haat price, bps of that price.
   * 10000 = a reseller may sell at up to twice haat's price. Keeps resale
   * pages from gouging buyers in haat's name.
   */
  resaleMaxMarginBps: z.number().int().min(0).max(30_000),
  /** Approve applications instantly instead of queueing them for review. */
  autoApprove: z.boolean(),
});
export type AmbassadorSettings = z.infer<typeof ambassadorSettingsSchema>;
export const DEFAULT_AMBASSADORS: AmbassadorSettings = {
  enabled: true,
  commissionBps: 1500,
  cookieDays: 30,
  minPayoutInrMinor: 1_000_00,
  resaleMaxMarginBps: 10_000,
  autoApprove: false,
};

// ---------------------------------------------------------------------------
// Seller payouts
// ---------------------------------------------------------------------------

export const payoutSettingsSchema = z.object({
  /**
   * Pay the shipping, duty and tax collected for a seller's bundle through to
   * that seller. True while sellers book and pay their own couriers (DDP);
   * switch off once haat books shipments on its own carrier account.
   */
  passThroughLogistics: z.boolean(),
  /** Smallest seller payout, INR paise — smaller balances roll forward. */
  minPayoutInrMinor: z.number().int().min(0).max(10_000_000),
});
export type PayoutSettings = z.infer<typeof payoutSettingsSchema>;
export const DEFAULT_PAYOUTS: PayoutSettings = {
  passThroughLogistics: true,
  minPayoutInrMinor: 100_00,
};

// ---------------------------------------------------------------------------
// Shipping rate card
// ---------------------------------------------------------------------------

const tariffSchema = z
  .object({
    /** Rupees for the first 500 g. */
    baseInr: z.number().int().min(0).max(100_000),
    /** Rupees for each additional 500 g (or part of it). */
    per500gInr: z.number().int().min(0).max(100_000),
    /** Delivery estimate in business days, inclusive. */
    etaMin: z.number().int().min(1).max(60),
    etaMax: z.number().int().min(1).max(90),
  })
  .refine((t) => t.etaMax >= t.etaMin, { message: "Latest delivery can't be before earliest." });

export const shippingSettingsSchema = z.object({
  /** Per-destination tariffs, keyed by ISO-3166 alpha-2. */
  rates: z.record(z.string().regex(/^[A-Z]{2}$/), tariffSchema),
  /** Any destination without its own row ("Other" at checkout). */
  restOfWorld: tariffSchema,
  /** Heaviest single parcel accepted, grams. */
  maxWeightG: z.number().int().min(1_000).max(70_000),
});
export type ShippingTariff = z.infer<typeof tariffSchema>;
export type ShippingSettings = z.infer<typeof shippingSettingsSchema>;

/** The rate card checkout has charged since launch (BUSINESS-DECISIONS §1). */
export const DEFAULT_SHIPPING: ShippingSettings = {
  rates: {
    US: { baseInr: 1000, per500gInr: 670, etaMin: 5, etaMax: 9 },
    GB: { baseInr: 1050, per500gInr: 630, etaMin: 4, etaMax: 8 },
    AE: { baseInr: 700, per500gInr: 450, etaMin: 3, etaMax: 6 },
    CA: { baseInr: 1150, per500gInr: 740, etaMin: 6, etaMax: 10 },
    AU: { baseInr: 1550, per500gInr: 970, etaMin: 7, etaMax: 12 },
    SG: { baseInr: 800, per500gInr: 500, etaMin: 4, etaMax: 7 },
    DE: { baseInr: 1000, per500gInr: 640, etaMin: 5, etaMax: 9 },
    FR: { baseInr: 1000, per500gInr: 640, etaMin: 5, etaMax: 9 },
    // Domestic India — one flat rate regardless of weight.
    IN: { baseInr: 100, per500gInr: 0, etaMin: 2, etaMax: 5 },
  },
  restOfWorld: { baseInr: 1700, per500gInr: 1000, etaMin: 8, etaMax: 18 },
  maxWeightG: 30_000,
};

// ---------------------------------------------------------------------------
// haat Ads — campaigns haat's ads team runs for sellers
// ---------------------------------------------------------------------------

export const adsSettingsSchema = z.object({
  /** Sellers can request campaigns. Off: the page says requests are paused. */
  enabled: z.boolean(),
  /** haat's management fee on the ad spend. 1000 bps = 10%. */
  managementFeeBps: z.number().int().min(0).max(5_000),
  /**
   * haat's own money added on top of the seller's budget — the "together"
   * in "we grow together". 2000 bps = haat adds 20% of the seller's spend.
   */
  coInvestBps: z.number().int().min(0).max(10_000),
  /** Smallest monthly ad budget the team takes on (paise). */
  minMonthlyBudgetInrMinor: z.number().int().min(0).max(100_000_000),
});
export type AdsSettings = z.infer<typeof adsSettingsSchema>;
export const DEFAULT_ADS: AdsSettings = {
  enabled: true,
  managementFeeBps: 1000,
  coInvestBps: 0,
  minMonthlyBudgetInrMinor: 5_000_00,
};

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

export const SETTINGS_SECTIONS = {
  pricing: { schema: pricingSettingsSchema, defaults: DEFAULT_PRICING },
  ambassadors: { schema: ambassadorSettingsSchema, defaults: DEFAULT_AMBASSADORS },
  payouts: { schema: payoutSettingsSchema, defaults: DEFAULT_PAYOUTS },
  shipping: { schema: shippingSettingsSchema, defaults: DEFAULT_SHIPPING },
  ads: { schema: adsSettingsSchema, defaults: DEFAULT_ADS },
} as const;

export type SettingsSection = keyof typeof SETTINGS_SECTIONS;
export type SettingsOf<S extends SettingsSection> = (typeof SETTINGS_SECTIONS)[S]["defaults"];

/**
 * Merge a stored document over the defaults, keeping only fields that
 * validate. A stored row written by an older version (missing a newer
 * field) or hand-edited into nonsense degrades to defaults field by field
 * rather than failing the whole section.
 */
export function resolveSection<S extends SettingsSection>(
  section: S,
  stored: unknown,
): SettingsOf<S> {
  const { schema, defaults } = SETTINGS_SECTIONS[section];
  if (!stored || typeof stored !== "object") return defaults as SettingsOf<S>;
  const merged = {
    ...(defaults as Record<string, unknown>),
    ...(stored as Record<string, unknown>),
  };
  const whole = schema.safeParse(merged);
  if (whole.success) return whole.data as SettingsOf<S>;
  // Field-by-field fallback: keep each stored field only if swapping it into
  // the defaults still validates.
  const out: Record<string, unknown> = { ...(defaults as Record<string, unknown>) };
  for (const [k, v] of Object.entries(stored as Record<string, unknown>)) {
    if (!(k in out)) continue;
    const candidate = { ...out, [k]: v };
    if (schema.safeParse(candidate).success) out[k] = v;
  }
  return out as SettingsOf<S>;
}

/**
 * Cross-section invariants checked on save. Returns an error message, or
 * null when the combination is safe.
 */
export function checkEconomicsInvariants(
  pricing: PricingSettings,
  ambassadors: AmbassadorSettings,
): string | null {
  if (ambassadors.commissionBps > pricing.markupBps) {
    return `Ambassador commission (${bpsLabel(ambassadors.commissionBps)}) can't exceed haat's margin (${bpsLabel(pricing.markupBps)}) — every ambassador sale would lose money.`;
  }
  return null;
}

/** 2500 → "25%", 1250 → "12.5%". */
export function bpsLabel(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2).replace(/0+$/, "")}%`;
}
