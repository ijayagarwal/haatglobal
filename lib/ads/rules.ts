/**
 * haat Ads — the rules, pure. Costs, status transitions, campaign codes and
 * tracked links; no DB, no env, so it is unit-tested directly and the
 * seller's request form can show the same numbers the server will store.
 *
 * Money: integer paise. Rates: basis points (100 bps = 1%).
 */

import type { AdCampaignGoal, AdCampaignStatus } from "@/lib/db/schema/ad-campaigns";

export const AD_GOALS = [
  "sales",
  "festive",
  "new_market",
  "visibility",
  "launch",
] as const satisfies readonly AdCampaignGoal[];

/** Where the team can run a campaign. Keys are stored; labels live in i18n. */
export const AD_CHANNELS = ["meta", "google", "pinterest", "youtube", "creators", "haat"] as const;
export type AdChannel = (typeof AD_CHANNELS)[number];

/** Countries a campaign can target — the destinations haat ships to. */
export const AD_MARKETS = ["US", "GB", "CA", "AU", "AE", "SG", "DE", "FR", "IN"] as const;
export type AdMarket = (typeof AD_MARKETS)[number];

export const AD_DURATIONS = [14, 30, 60, 90] as const;
export const AD_CONTACT_METHODS = ["whatsapp", "call", "email"] as const;
export type AdContactMethod = (typeof AD_CONTACT_METHODS)[number];

/** Monthly budget shortcuts in the request form (rupees). */
export const AD_BUDGET_PRESETS_INR = [5_000, 10_000, 25_000, 50_000, 1_00_000] as const;

/** Most pieces one campaign promotes — focus beats a catalogue dump. */
export const AD_MAX_PRODUCTS = 12;
/** Open requests a seller may have at once (anti-spam, and focus). */
export const AD_MAX_OPEN_PER_SELLER = 3;

// ---------------------------------------------------------------------------
// Cost
// ---------------------------------------------------------------------------

export type CampaignCost = {
  /** Ad spend the seller funds for the whole campaign. */
  adSpendInrMinor: number;
  /** haat's management fee on that spend. */
  feeInrMinor: number;
  /** What the seller pays in total: spend + fee. */
  sellerPaysInrMinor: number;
  /** haat's own money added to the media budget (co-investment). */
  haatAddsInrMinor: number;
  /** Everything that goes to the ad platforms: seller spend + haat's. */
  totalMediaInrMinor: number;
};

/**
 * The cost of a campaign at given terms. A monthly budget is prorated over
 * the duration (30 days = one month), so a 14-day campaign at ₹10,000 a
 * month spends ₹4,667.
 */
export function campaignCost(input: {
  monthlyBudgetInrMinor: number;
  durationDays: number;
  managementFeeBps: number;
  coInvestBps: number;
}): CampaignCost {
  const monthly = Math.max(0, Math.round(input.monthlyBudgetInrMinor));
  const days = Math.max(0, Math.round(input.durationDays));
  const adSpend = Math.round((monthly * days) / 30);
  const fee = Math.floor((adSpend * Math.max(0, input.managementFeeBps)) / 10_000);
  const haatAdds = Math.floor((adSpend * Math.max(0, input.coInvestBps)) / 10_000);
  return {
    adSpendInrMinor: adSpend,
    feeInrMinor: fee,
    sellerPaysInrMinor: adSpend + fee,
    haatAddsInrMinor: haatAdds,
    totalMediaInrMinor: adSpend + haatAdds,
  };
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

const TRANSITIONS: Record<AdCampaignStatus, readonly AdCampaignStatus[]> = {
  requested: ["in_review", "proposed", "declined", "cancelled"],
  in_review: ["proposed", "declined", "cancelled"],
  // Back to in_review when the seller asks for changes to the plan.
  proposed: ["approved", "in_review", "declined", "cancelled"],
  approved: ["live", "declined", "cancelled"],
  live: ["completed"],
  completed: [],
  declined: [],
  cancelled: [],
};

export function canTransition(from: AdCampaignStatus, to: AdCampaignStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Still being worked on — counts against the seller's open-request cap. */
export function isOpenCampaign(status: AdCampaignStatus): boolean {
  return (
    status === "requested" ||
    status === "in_review" ||
    status === "proposed" ||
    status === "approved"
  );
}

/**
 * A seller may withdraw any time before launch — but not once their budget
 * has been paid (that needs the team, to settle the money).
 */
export function sellerCanCancel(status: AdCampaignStatus, paid: boolean): boolean {
  if (paid) return false;
  return isOpenCampaign(status);
}

export function sellerCanApprove(status: AdCampaignStatus): boolean {
  return status === "proposed";
}

// ---------------------------------------------------------------------------
// Codes + tracked links
// ---------------------------------------------------------------------------

// No 0/O/1/I/L — read over the phone without confusion.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** ADS-7K3F9Q. `random` is injectable for tests. */
export function makeCampaignCode(
  random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): string {
  const bytes = random(6);
  let out = "";
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return `ADS-${out}`;
}

const UTM_SOURCE: Record<AdChannel, string> = {
  meta: "meta",
  google: "google",
  pinterest: "pinterest",
  youtube: "youtube",
  creators: "creator",
  haat: "haat",
};

/**
 * The product link the team puts in an ad, tagged so analytics can tell
 * which campaign and channel brought the visit.
 */
export function trackedProductUrl(
  siteUrl: string,
  slug: string,
  code: string,
  channel: AdChannel,
): string {
  const params = new URLSearchParams({
    utm_source: UTM_SOURCE[channel],
    utm_medium: channel === "haat" ? "feature" : "paid",
    utm_campaign: code.toLowerCase(),
  });
  return `${siteUrl.replace(/\/$/, "")}/products/${slug}?${params.toString()}`;
}

export function isAdChannel(v: unknown): v is AdChannel {
  return typeof v === "string" && (AD_CHANNELS as readonly string[]).includes(v);
}
