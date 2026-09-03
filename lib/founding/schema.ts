/**
 * The First Hundred — application form schema and its option lists.
 *
 * Pure Zod + constants, no DB and no "server-only", so the option lists can be
 * rendered by a client form and validated by a Server Action from the same
 * source. A select whose options disagree with the validator is how a form
 * ends up rejecting a value it just offered.
 */

import { z } from "zod";
import { LIMITS } from "./limits";

// ---------------------------------------------------------------------------
// Option lists — the labels are the questions as a maker would answer them,
// the values are the DB enums.
// ---------------------------------------------------------------------------

export const APPLICANT_KINDS = [
  {
    value: "artisan",
    label: "Individual artisan",
    blurb: "You make the work yourself, by hand.",
  },
  {
    value: "family_workshop",
    label: "Family workshop",
    blurb: "A few hands, usually one family, one craft.",
  },
  {
    value: "cooperative",
    label: "Cooperative or cluster",
    blurb: "A group of makers producing together.",
  },
  {
    value: "d2c_brand",
    label: "D2C brand",
    blurb: "You sell your own products online in India today.",
  },
  {
    value: "exporter",
    label: "Exporter or manufacturer",
    blurb: "You already produce at volume, perhaps for others.",
  },
] as const;

export const PRODUCTION_BANDS = [
  { value: "under_50", label: "Under 50 pieces" },
  { value: "50_200", label: "50 – 200 pieces" },
  { value: "200_1000", label: "200 – 1,000 pieces" },
  { value: "1000_plus", label: "Over 1,000 pieces" },
] as const;

export const REVENUE_BANDS = [
  { value: "pre_revenue", label: "Not selling yet" },
  { value: "under_1l", label: "Under ₹1 lakh" },
  { value: "1l_5l", label: "₹1 – 5 lakh" },
  { value: "5l_25l", label: "₹5 – 25 lakh" },
  { value: "25l_plus", label: "Over ₹25 lakh" },
] as const;

export const EXPORT_EXPERIENCE = [
  { value: "never", label: "Never shipped abroad" },
  { value: "occasionally", label: "A few international orders" },
  { value: "regularly", label: "We export regularly" },
] as const;

export const REFERRAL_SOURCES = [
  "Instagram",
  "A friend or another maker",
  "Search",
  "An exhibition or fair",
  "A haat field representative",
  "Somewhere else",
] as const;

// ---------------------------------------------------------------------------
// Field schemas
// ---------------------------------------------------------------------------

const values = <T extends readonly { value: string }[]>(opts: T) =>
  opts.map((o) => o.value) as unknown as [string, ...string[]];

/** Same shape the seller signup uses, so a converted applicant matches. */
const phone = z
  .string()
  .trim()
  .regex(/^(\+91)?[6-9][0-9]{9}$/, "Enter your 10-digit mobile (starts 6/7/8/9)");

/**
 * Optional URL-ish field. Makers paste "instagram.com/handle" and
 * "@handle" far more often than a full https URL, and bouncing them for it
 * would lose exactly the applicants this programme is for. Stored as typed;
 * normalising is a review-time problem, not a submit-time one.
 */
const optionalLink = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));

export const foundingApplicationSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(LIMITS.fullName.min, "Tell us your name")
    .max(LIMITS.fullName.max, `Keep this under ${LIMITS.fullName.max} characters`),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("That email doesn't look right")
    .max(LIMITS.email.max),
  phone,

  brandName: z
    .string()
    .trim()
    .min(LIMITS.brandName.min, "What do you call your work?")
    .max(LIMITS.brandName.max, `Keep this under ${LIMITS.brandName.max} characters`),
  applicantKind: z.enum(values(APPLICANT_KINDS), {
    message: "Pick the one that fits closest",
  }),
  city: z.string().trim().min(LIMITS.city.min, "Which city or town?").max(LIMITS.city.max),
  state: z.string().trim().min(LIMITS.state.min, "Which state?").max(LIMITS.state.max),
  categoryPrimary: z.string().trim().min(1, "Choose what you make").max(LIMITS.categoryPrimary.max),
  yearsMaking: z.coerce
    .number()
    .int()
    .min(LIMITS.yearsMaking.min)
    .max(LIMITS.yearsMaking.max, `That would be a record — up to ${LIMITS.yearsMaking.max}`)
    .optional(),
  teamSize: z.coerce
    .number()
    .int()
    .min(LIMITS.teamSize.min, "At least one person")
    .max(LIMITS.teamSize.max)
    .optional(),

  website: optionalLink,
  instagram: optionalLink,
  otherPlatforms: z
    .string()
    .trim()
    .max(LIMITS.otherPlatforms.max)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),

  productionBand: z.enum(values(PRODUCTION_BANDS), {
    message: "Roughly how much can you make in a month?",
  }),
  revenueBand: z
    .enum(values(REVENUE_BANDS))
    .optional()
    .or(z.literal("").transform(() => undefined)),
  exportExperience: z.enum(values(EXPORT_EXPERIENCE), {
    message: "Have you shipped abroad before?",
  }),
  hasGst: z.boolean().default(false),
  hasIec: z.boolean().default(false),
  canShipSamples: z.boolean().default(false),

  productStory: z
    .string()
    .trim()
    .min(
      LIMITS.productStory.min,
      `A few sentences, please — at least ${LIMITS.productStory.min} characters. This is the part we actually read.`,
    )
    .max(LIMITS.productStory.max, `Keep it under ${LIMITS.productStory.max} characters`),
  whyHaat: z
    .string()
    .trim()
    .max(LIMITS.whyHaat.max, `Keep it under ${LIMITS.whyHaat.max} characters`)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  referralSource: z
    .string()
    .trim()
    .max(LIMITS.referralSource.max)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),

  /**
   * Honeypot.
   *
   * Deliberately NOT rejected here. The previous version named this field
   * "companyWebsiteUrl" and gave it a <label>Company website</label>, which is
   * exactly the shape Chrome's address autofill looks for — and Chrome ignores
   * autocomplete="off" for organisation-like fields. A browser filling it made
   * the schema fail, the action returned a fake success, and a real seller's
   * application vanished with a "That's with us." on screen.
   *
   * So it is now a signal, not a verdict: anything in here is recorded for a
   * reviewer and the application is saved regardless. Losing one genuine
   * applicant to an autofill quirk costs more than reading one spam row.
   */
  botField: z.string().max(500).optional(),
});

export type FoundingApplicationInput = z.infer<typeof foundingApplicationSchema>;

/** Normalise a phone to bare 10 digits, matching seller registration. */
export function normalisePhone(value: string): string {
  return value.trim().replace(/^\+91/, "");
}
