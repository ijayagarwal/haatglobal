/**
 * Navratri 2026 — the storefront's festive edit, in code (no admin images
 * needed) and switching itself off when the festival ends. Pure +
 * client-safe; every check takes `now`, so it is unit-tested to the minute.
 *
 * Sharad Navratri 2026: nine nights, Sunday 11 – Monday 19 October
 * (Vijayadashami / Dussehra follows on Tuesday 20 October). The edit runs
 * from the shopping lead-in until the ninth night ends at midnight IST —
 * from 20 October 00:00 IST nothing festive renders and /navratri
 * redirects home. Extending to Dussehra is one date: ENDS_AT.
 *
 * The colour of each night follows the weekday the festival starts on (a
 * Sunday this year, so orange first). Nights 1–7 agree across sources;
 * nights 8–9 vary by region — purple and peacock green are the most common.
 */

const IST = "+05:30";

/** First moment the edit shows (pre-festival shopping matters most). */
export const NAVRATRI_STARTS_AT = new Date(`2026-09-28T00:00:00${IST}`);
/** The ninth night ends at midnight, India time. */
export const NAVRATRI_ENDS_AT = new Date(`2026-10-20T00:00:00${IST}`);

export type NavratriNight = {
  night: number;
  /** YYYY-MM-DD (India). */
  date: string;
  goddess: string;
  colour: string;
  /** Swatch for the colour — shown small, as information, not decoration. */
  hex: string;
};

export const NAVRATRI_NIGHTS: readonly NavratriNight[] = [
  { night: 1, date: "2026-10-11", goddess: "Shailaputri", colour: "Orange", hex: "#C9692A" },
  { night: 2, date: "2026-10-12", goddess: "Brahmacharini", colour: "White", hex: "#FFFFFF" },
  { night: 3, date: "2026-10-13", goddess: "Chandraghanta", colour: "Red", hex: "#A8322D" },
  { night: 4, date: "2026-10-14", goddess: "Kushmanda", colour: "Royal blue", hex: "#2F4F9E" },
  { night: 5, date: "2026-10-15", goddess: "Skandamata", colour: "Yellow", hex: "#E1B53E" },
  { night: 6, date: "2026-10-16", goddess: "Katyayani", colour: "Green", hex: "#4A7A3C" },
  { night: 7, date: "2026-10-17", goddess: "Kalaratri", colour: "Grey", hex: "#8C8A85" },
  { night: 8, date: "2026-10-18", goddess: "Mahagauri", colour: "Purple", hex: "#6C4389" },
  { night: 9, date: "2026-10-19", goddess: "Siddhidatri", colour: "Peacock green", hex: "#1E6E6A" },
];

export function isNavratriLive(now: Date = new Date()): boolean {
  return now >= NAVRATRI_STARTS_AT && now < NAVRATRI_ENDS_AT;
}

/** The calendar date in India — the festival's clock, wherever the buyer is. */
export function indiaDateKey(now: Date): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Tonight's night of Navratri (India time), or null before / after. */
export function navratriNightOn(now: Date = new Date()): NavratriNight | null {
  if (!isNavratriLive(now)) return null;
  const key = indiaDateKey(now);
  return NAVRATRI_NIGHTS.find((n) => n.date === key) ?? null;
}

/** Whole days until the first night (India time); 0 once it has begun. */
export function daysUntilNavratri(now: Date = new Date()): number {
  const first = Date.parse(`${NAVRATRI_NIGHTS[0].date}T00:00:00${IST}`);
  const today = Date.parse(`${indiaDateKey(now)}T00:00:00${IST}`);
  return Math.max(0, Math.round((first - today) / 86_400_000));
}

/** "Sun 11 Oct" for a night's date. */
export function nightDateLabel(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(`${date}T12:00:00${IST}`));
}

/**
 * The festive edit's shelves: what people shop for the nine nights, found by
 * whole-word matches in listing titles — plurals and "-ware" allowed, so
 * "bangle" finds "bangles" and "brass" finds "brassware", but "kada" can't
 * match "kadai" and "nath" can't match "Nathdwara". Order = page order.
 */
export const NAVRATRI_SHELVES = [
  {
    key: "garba",
    title: "Dressed for garba",
    caption: "Chaniya cholis, bandhani and mirror-work — made for nine nights of dancing.",
    words: [
      "chaniya",
      "choli",
      "lehenga",
      "ghagra",
      "kediyu",
      "bandhani",
      "bandhej",
      "leheriya",
      "mirror work",
      "mirror-work",
      "garba",
      "dandiya",
      "navratri",
      "odhni",
      "dupatta",
    ],
  },
  {
    key: "jewellery",
    title: "Jewellery for the nine nights",
    caption: "Oxidised silver, jhumkas and kadas that catch the light on the garba floor.",
    words: [
      "jhumka",
      "jhumki",
      "oxidised",
      "oxidized",
      "chandbali",
      "kada",
      "bangle",
      "maang tikka",
      "tikka",
      "nath",
      "payal",
      "anklet",
      "kundan",
      "temple jewellery",
      "temple jewelry",
      "haath phool",
      "choker",
    ],
  },
  {
    key: "puja",
    title: "For the puja and the home",
    caption: "Brass diyas, thalis and torans — the rituals of the season, hand-made.",
    words: [
      "brass",
      "diya",
      "puja",
      "pooja",
      "thali",
      "kalash",
      "toran",
      "rangoli",
      "lamp",
      "incense",
      "agarbatti",
      "durga",
      "devi",
      "bell metal",
    ],
  },
  {
    key: "gifts",
    title: "Gifts for Dussehra and beyond",
    caption: "Silks, stoles and handloom to give when the nine nights end.",
    words: [
      "silk",
      "saree",
      "sari",
      "stole",
      "shawl",
      "pashmina",
      "handloom",
      "banarasi",
      "ikat",
      "chikankari",
      "kanjivaram",
    ],
  },
] as const;

export type NavratriShelfKey = (typeof NAVRATRI_SHELVES)[number]["key"];

/**
 * Postgres regex (use with ~*) for a shelf: whole words, optional plural or
 * "-ware". Spaces in a phrase also match a hyphen or nothing ("mirror work",
 * "mirror-work", "mirrorwork").
 */
export function shelfPattern(words: readonly string[]): string {
  const alts = words.map((w) =>
    w
      .toLowerCase()
      .replace(/[^a-z0-9 -]/g, "")
      .replace(/ /g, "[ -]?"),
  );
  return `\\m(${alts.join("|")})(s|es|ware)?\\M`;
}
