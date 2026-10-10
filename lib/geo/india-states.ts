/**
 * India's states and union territories — canonical names, URL slugs, and
 * the spellings sellers actually type.
 *
 * sellers.state is free text from onboarding ("Rajasthan", "rajasthan ",
 * "RJ", "Orissa"), so anything that groups or filters by state goes through
 * normalizeIndianState() first. Pure + client-safe.
 */

export type IndianState = {
  /** Canonical display name. */
  name: string;
  /** URL-safe key, used by the buyer "Made in" filter (`?from=`). */
  slug: string;
  /** Other spellings, abbreviations and former names (lowercase). */
  aliases: readonly string[];
};

export const INDIAN_STATES: readonly IndianState[] = [
  {
    name: "Andaman and Nicobar Islands",
    slug: "andaman-nicobar",
    aliases: [
      "an",
      "andaman",
      "andaman & nicobar",
      "andaman & nicobar islands",
      "andaman and nicobar",
    ],
  },
  { name: "Andhra Pradesh", slug: "andhra-pradesh", aliases: ["ap", "andhra"] },
  { name: "Arunachal Pradesh", slug: "arunachal-pradesh", aliases: ["ar", "arunachal"] },
  { name: "Assam", slug: "assam", aliases: ["as"] },
  { name: "Bihar", slug: "bihar", aliases: ["br"] },
  { name: "Chandigarh", slug: "chandigarh", aliases: ["ch"] },
  {
    name: "Chhattisgarh",
    slug: "chhattisgarh",
    aliases: ["cg", "ct", "chattisgarh", "chhatisgarh"],
  },
  {
    name: "Dadra and Nagar Haveli and Daman and Diu",
    slug: "dnh-dd",
    aliases: [
      "dn",
      "dd",
      "dnh",
      "daman",
      "diu",
      "daman and diu",
      "daman & diu",
      "dadra and nagar haveli",
      "dadra & nagar haveli",
    ],
  },
  { name: "Delhi", slug: "delhi", aliases: ["dl", "new delhi", "nct of delhi", "nct delhi"] },
  { name: "Goa", slug: "goa", aliases: ["ga"] },
  { name: "Gujarat", slug: "gujarat", aliases: ["gj", "gujrat"] },
  { name: "Haryana", slug: "haryana", aliases: ["hr"] },
  { name: "Himachal Pradesh", slug: "himachal-pradesh", aliases: ["hp", "himachal"] },
  {
    name: "Jammu and Kashmir",
    slug: "jammu-kashmir",
    aliases: ["jk", "j&k", "j & k", "jammu & kashmir", "kashmir", "jammu"],
  },
  { name: "Jharkhand", slug: "jharkhand", aliases: ["jh"] },
  { name: "Karnataka", slug: "karnataka", aliases: ["ka"] },
  { name: "Kerala", slug: "kerala", aliases: ["kl"] },
  { name: "Ladakh", slug: "ladakh", aliases: ["la"] },
  { name: "Lakshadweep", slug: "lakshadweep", aliases: ["ld"] },
  { name: "Madhya Pradesh", slug: "madhya-pradesh", aliases: ["mp"] },
  { name: "Maharashtra", slug: "maharashtra", aliases: ["mh"] },
  { name: "Manipur", slug: "manipur", aliases: ["mn"] },
  { name: "Meghalaya", slug: "meghalaya", aliases: ["ml"] },
  { name: "Mizoram", slug: "mizoram", aliases: ["mz"] },
  { name: "Nagaland", slug: "nagaland", aliases: ["nl"] },
  { name: "Odisha", slug: "odisha", aliases: ["od", "or", "orissa"] },
  { name: "Puducherry", slug: "puducherry", aliases: ["py", "pondicherry", "pondy"] },
  { name: "Punjab", slug: "punjab", aliases: ["pb"] },
  { name: "Rajasthan", slug: "rajasthan", aliases: ["rj", "raj"] },
  { name: "Sikkim", slug: "sikkim", aliases: ["sk"] },
  { name: "Tamil Nadu", slug: "tamil-nadu", aliases: ["tn", "tamilnadu"] },
  { name: "Telangana", slug: "telangana", aliases: ["ts", "tg"] },
  { name: "Tripura", slug: "tripura", aliases: ["tr"] },
  { name: "Uttar Pradesh", slug: "uttar-pradesh", aliases: ["up"] },
  { name: "Uttarakhand", slug: "uttarakhand", aliases: ["uk", "ut", "uttaranchal"] },
  { name: "West Bengal", slug: "west-bengal", aliases: ["wb", "bengal"] },
];

function key(raw: string): string {
  return raw.trim().toLowerCase().replace(/[.]/g, "").replace(/\s+/g, " ");
}

const BY_KEY = new Map<string, IndianState>();
for (const s of INDIAN_STATES) {
  BY_KEY.set(key(s.name), s);
  BY_KEY.set(s.slug, s);
  for (const a of s.aliases) BY_KEY.set(key(a), s);
}
const BY_SLUG = new Map(INDIAN_STATES.map((s) => [s.slug, s]));

/** The canonical state for whatever a seller typed, or null if unknown. */
export function normalizeIndianState(raw: string | null | undefined): IndianState | null {
  if (!raw) return null;
  return BY_KEY.get(key(raw)) ?? null;
}

export function indianStateBySlug(slug: string | null | undefined): IndianState | null {
  return slug ? (BY_SLUG.get(slug) ?? null) : null;
}

/**
 * Every lowercase spelling that means this state — what a SQL filter
 * matches `lower(trim(sellers.state))` against.
 */
export function stateSpellings(state: IndianState): string[] {
  return Array.from(new Set([key(state.name), state.slug.replace(/-/g, " "), ...state.aliases]));
}
