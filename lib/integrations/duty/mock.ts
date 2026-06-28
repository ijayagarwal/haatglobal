/**
 * MockDutyProvider — Build Spec §8.2 stand-in for Zonos / EasyShip.
 *
 * Two parts:
 *   • Import duty rate keyed by (destination, HS 4-digit prefix), falling
 *     back to a country-default MFN rate for chapters we haven't tabulated.
 *   • Destination VAT/GST keyed by destination only — most countries apply
 *     one flat rate on landed value (item + shipping + duty); the few that
 *     don't (e.g. the US below the de-minimis threshold) get a zero.
 *
 * The MVP table covers the destinations our SHIP_TO_COUNTRIES list exposes
 * (the eight export corridors plus domestic India); everything else returns
 * a zero-duty quote with `ddp: false` (a hint to the UI that we don't
 * promise landed-cost certainty there).
 *
 * Numbers are rough but defensible — picked from country MFN tariff
 * schedules + standard VAT rates as of 2026-05. They'll be replaced by
 * the real provider when we wire Zonos in Phase 4.
 */

import type { DutyInput, DutyProvider, DutyQuote } from "./types";

/**
 * US de-minimis is $800. Below that, both duty AND most state-level sales
 * tax obligations sit with the buyer; we surface zero on the haat side and
 * call the listing DDP. (The buyer-state sales-tax piece becomes a real
 * problem at scale — tracked for the real provider swap.)
 */
export const US_DE_MINIMIS_INR_MINOR = 6_800_000; // ~$800 at the mock FX sheet
const DEFAULT_MFN = 0.05;

type CountryProfile = {
  vatRate: number;
  /** HS 4-digit prefix → duty rate. Missing prefix uses `defaultDuty`. */
  hsDuty: Record<string, number>;
  defaultDuty: number;
  ddpSupported: boolean;
  /** Optional notes appended to the quote. */
  notes?: string[];
};

const PROFILES: Record<string, CountryProfile> = {
  US: {
    vatRate: 0, // state sales tax left to the buyer (post-Wayfair complications)
    hsDuty: {
      "6214": 0.05, // silk shawls / scarves
      "6912": 0.08, // ceramic dinnerware
      "6914": 0.08, // other ceramic articles
      "0904": 0, // pepper
      "0908": 0, // cardamom / spices
      "1511": 0, // coconut oil
      "1513": 0, // coconut/palm-kernel
      "7113": 0.05, // jewellery
      "4202": 0.08, // leather bags
    },
    defaultDuty: DEFAULT_MFN,
    ddpSupported: true,
  },
  GB: {
    vatRate: 0.2,
    hsDuty: {
      "6214": 0.12,
      "6912": 0.05,
      "6914": 0.05,
      "0904": 0,
      "0908": 0,
      "1511": 0,
      "1513": 0,
      "7113": 0.04,
      "4202": 0.09,
    },
    defaultDuty: DEFAULT_MFN,
    ddpSupported: true,
  },
  AE: {
    vatRate: 0.05,
    hsDuty: {
      "6214": 0.05,
      "6912": 0.05,
      "6914": 0.05,
      "0904": 0.05,
      "0908": 0.05,
      "1511": 0.05,
      "1513": 0.05,
      "7113": 0.05,
      "4202": 0.05,
    },
    defaultDuty: 0.05,
    ddpSupported: true,
  },
  CA: {
    vatRate: 0.05, // federal GST only; provincial PST / HST left out at MVP
    hsDuty: {
      "6214": 0.16,
      "6912": 0.07,
      "6914": 0.07,
      "0904": 0,
      "0908": 0,
      "1511": 0,
      "1513": 0,
      "7113": 0.05,
      "4202": 0.085,
    },
    defaultDuty: DEFAULT_MFN,
    ddpSupported: true,
    notes: ["Provincial PST/HST may apply at delivery — varies by province."],
  },
  AU: {
    vatRate: 0.1,
    hsDuty: {
      "6214": 0.1,
      "6912": 0.05,
      "6914": 0.05,
      "0904": 0,
      "0908": 0,
      "1511": 0,
      "1513": 0,
      "7113": 0.05,
      "4202": 0.05,
    },
    defaultDuty: DEFAULT_MFN,
    ddpSupported: true,
  },
  SG: {
    vatRate: 0.09,
    hsDuty: {
      "6214": 0,
      "6912": 0,
      "6914": 0,
      "0904": 0,
      "0908": 0,
      "1511": 0,
      "1513": 0,
      "7113": 0,
      "4202": 0,
    },
    defaultDuty: 0, // Singapore is broadly tariff-free
    ddpSupported: true,
  },
  DE: {
    vatRate: 0.19,
    hsDuty: {
      "6214": 0.12,
      "6912": 0.05,
      "6914": 0.05,
      "0904": 0,
      "0908": 0,
      "1511": 0,
      "1513": 0,
      "7113": 0.04,
      "4202": 0.09,
    },
    defaultDuty: DEFAULT_MFN,
    ddpSupported: true,
  },
  FR: {
    vatRate: 0.2,
    hsDuty: {
      "6214": 0.12,
      "6912": 0.05,
      "6914": 0.05,
      "0904": 0,
      "0908": 0,
      "1511": 0,
      "1513": 0,
      "7113": 0.04,
      "4202": 0.09,
    },
    defaultDuty: DEFAULT_MFN,
    ddpSupported: true,
  },
  // Domestic India — no cross-border import duty, and any GST is already
  // baked into the seller's listed price. So the landed cost is just
  // item + the flat ₹100 shipping: zero duty, zero added tax, fully DDP.
  IN: {
    vatRate: 0,
    hsDuty: {},
    defaultDuty: 0,
    ddpSupported: true,
  },
};

export function quoteMockDuty(input: DutyInput): DutyQuote {
  const profile = PROFILES[input.toCountry];
  if (!profile) {
    return {
      dutyInrMinor: 0,
      taxInrMinor: 0,
      ddp: false,
      notes: [
        `We don't compute landed cost for ${input.toCountry} yet — duties + taxes may apply at delivery.`,
      ],
    };
  }

  // US de-minimis short-circuit: shipments below the threshold owe neither
  // import duty nor federal-level tax. Cleaner UX than rendering a $0.00
  // line for both.
  if (input.toCountry === "US" && input.declaredValueInrMinor < US_DE_MINIMIS_INR_MINOR) {
    return {
      dutyInrMinor: 0,
      taxInrMinor: 0,
      ddp: true,
      notes: ["Under US de-minimis ($800) — no import duty or federal tax."],
    };
  }

  const prefix = hsPrefix4(input.hsCode);
  const dutyRate =
    prefix && profile.hsDuty[prefix] !== undefined ? profile.hsDuty[prefix] : profile.defaultDuty;
  const dutyInrMinor = Math.round(input.declaredValueInrMinor * dutyRate);

  // VAT is on (item + shipping + duty). Standard DDP destination math.
  const vatableInrMinor = input.declaredValueInrMinor + input.shippingInrMinor + dutyInrMinor;
  const taxInrMinor = Math.round(vatableInrMinor * profile.vatRate);

  const notes: string[] = [];
  if (dutyRate > 0) {
    notes.push(
      `${formatRate(dutyRate)} import duty on HS ${prefix ?? "??"} to ${input.toCountry}.`,
    );
  }
  if (profile.vatRate > 0) {
    notes.push(`${formatRate(profile.vatRate)} ${input.toCountry} VAT/GST.`);
  }
  if (profile.notes) notes.push(...profile.notes);

  return { dutyInrMinor, taxInrMinor, ddp: profile.ddpSupported, notes };
}

export class MockDutyProvider implements DutyProvider {
  async quote(input: DutyInput): Promise<DutyQuote> {
    return quoteMockDuty(input);
  }
}

function hsPrefix4(hs: string | null): string | null {
  if (!hs) return null;
  const cleaned = hs.replace(/[^0-9]/g, "");
  return cleaned.length >= 4 ? cleaned.slice(0, 4) : null;
}

function formatRate(r: number): string {
  // 0.05 → "5%", 0.085 → "8.5%". Avoid trailing-zero noise like "5.00%".
  const pct = r * 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

export const MOCK_DUTY_PROFILES = PROFILES;
