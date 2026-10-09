/**
 * Ambassador programme rules — pure (no DB, no env). Imported by the edge
 * proxy, server code and client components alike, and unit-tested directly.
 *
 * ATTRIBUTION
 *   A click sets the `haat_amb` cookie to `${CODE}.${issuedAtSeconds}`.
 *   Last click wins (an affiliate norm: whoever sent the buyer most recently
 *   gets the credit). The cookie lives for the maximum window; the window
 *   actually honoured (settings.ambassadors.cookieDays) is enforced at order
 *   time from the embedded timestamp, so an admin can shorten or lengthen it
 *   without re-issuing cookies.
 *
 * CODES
 *   Ambassador codes are 5 letters from their name + 3 characters from an
 *   alphabet without look-alikes (no 0/O, 1/I/L) — readable aloud, typeable
 *   from a story. Resale-link codes are `${ambassadorCode}-${4 chars}`, so the
 *   edge can attribute a resale visit without a database lookup.
 */

export const AMBASSADOR_COOKIE = "haat_amb";
export const AMBASSADOR_PARAM = "amb";
/** Cookie lifetime = the longest window an admin may configure. */
export const AMBASSADOR_COOKIE_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_RE = /^[A-Z0-9]{4,16}$/;
const RESALE_CODE_RE = /^([A-Z0-9]{4,16})-([A-Z0-9]{3,8})$/;

export function isValidAmbassadorCode(code: string): boolean {
  return CODE_RE.test(code);
}

function randomChars(n: number, random: () => number): string {
  let out = "";
  for (let i = 0; i < n; i++) out += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return out;
}

/** "Priya Sharma" → "PRIYA7KX". Falls back to "HAAT" for non-Latin names. */
export function generateAmbassadorCode(name: string, random: () => number = Math.random): string {
  const letters = name
    .normalize("NFKD")
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase()
    .replace(/[OIL]/g, "")
    .slice(0, 5);
  return `${letters.length >= 3 ? letters : "HAAT"}${randomChars(3, random)}`;
}

export function generateResaleCode(
  ambassadorCode: string,
  random: () => number = Math.random,
): string {
  return `${ambassadorCode}-${randomChars(4, random)}`;
}

/** The ambassador code embedded in a resale-link code, or null. */
export function ambassadorCodeFromResaleCode(resaleCode: string): string | null {
  const m = resaleCode.toUpperCase().match(RESALE_CODE_RE);
  return m ? m[1] : null;
}

export function isValidResaleCode(code: string): boolean {
  return RESALE_CODE_RE.test(code.toUpperCase());
}

export function encodeAttributionCookie(code: string, now: Date = new Date()): string {
  return `${code}.${Math.floor(now.getTime() / 1000)}`;
}

export function parseAttributionCookie(
  value: string | undefined | null,
): { code: string; issuedAt: Date } | null {
  if (!value) return null;
  const [code, ts] = value.split(".");
  if (!code || !isValidAmbassadorCode(code)) return null;
  const seconds = Number(ts);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return { code, issuedAt: new Date(seconds * 1000) };
}

export function isWithinAttributionWindow(
  issuedAt: Date,
  cookieDays: number,
  now = new Date(),
): boolean {
  const age = now.getTime() - issuedAt.getTime();
  return age >= -60_000 && age <= cookieDays * 86_400_000;
}

/**
 * The resale margin actually applied: never negative, never above the
 * programme ceiling relative to the CURRENT list price (a seller lowering
 * their price mustn't let an old margin balloon past the cap).
 */
export function effectiveResaleMargin(input: {
  marginInrMinor: number;
  listUnitInrMinor: number;
  maxMarginBps: number;
}): number {
  const cap = Math.floor((input.listUnitInrMinor * input.maxMarginBps) / 10_000);
  return Math.max(0, Math.min(Math.round(input.marginInrMinor), cap));
}

/**
 * What one order line earns its ambassador.
 *
 *   commission    = rate × seller price × qty × (1 − discount share)
 *   resale margin = margin × qty × (1 − discount share)
 *
 * A discount code is funded from haat's margin, and it shrinks what the
 * buyer paid for the line, so both earnings scale with what was actually
 * paid. Rounded down to the paisa.
 */
export function lineEarnings(input: {
  qty: number;
  sellerUnitInrMinor: number;
  resaleMarginUnitInrMinor: number;
  commissionBps: number;
  discountShare: number;
}): { commissionBaseInrMinor: number; commissionInrMinor: number; resaleMarginInrMinor: number } {
  const keep = 1 - Math.min(1, Math.max(0, input.discountShare));
  const base = Math.floor(Math.max(0, input.sellerUnitInrMinor) * input.qty * keep);
  return {
    commissionBaseInrMinor: base,
    commissionInrMinor: Math.max(0, Math.floor((base * input.commissionBps) / 10_000)),
    resaleMarginInrMinor: Math.max(
      0,
      Math.floor(Math.max(0, input.resaleMarginUnitInrMinor) * input.qty * keep),
    ),
  };
}

/**
 * An ambassador buying for themselves earns nothing — by account, or by the
 * email on the order (a guest checkout with their own address).
 */
export function isSelfReferral(
  ambassador: { userId: string; email?: string | null },
  buyer: { buyerUserId: string | null; buyerEmail: string },
): boolean {
  if (buyer.buyerUserId && buyer.buyerUserId === ambassador.userId) return true;
  const a = ambassador.email?.trim().toLowerCase();
  return Boolean(a && a === buyer.buyerEmail.trim().toLowerCase());
}

/** Earnings an ambassador would make per unit sold, for "you earn" hints. */
export function earningsPerUnit(sellerUnitInrMinor: number, commissionBps: number): number {
  return Math.floor((Math.max(0, sellerUnitInrMinor) * commissionBps) / 10_000);
}

/** Safe internal redirect target from a `?to=` param. */
export function safeInternalPath(to: string | null | undefined): string {
  if (!to || typeof to !== "string") return "/";
  if (!to.startsWith("/") || to.startsWith("//") || to.includes("\\")) return "/";
  return to.slice(0, 300);
}

export const AMBASSADOR_CHANNELS = [
  "instagram",
  "youtube",
  "whatsapp",
  "facebook",
  "blog",
  "store",
  "community",
  "other",
] as const;
export type AmbassadorChannel = (typeof AMBASSADOR_CHANNELS)[number];

export const AUDIENCE_SIZES = ["under_1k", "1k_10k", "10k_100k", "100k_plus"] as const;
export type AudienceSize = (typeof AUDIENCE_SIZES)[number];
