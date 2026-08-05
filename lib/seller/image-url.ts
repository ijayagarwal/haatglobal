/**
 * External image-URL validation.
 *
 * Some sellers already host their catalogue photos somewhere else (their own
 * site, a Drive/CDN link, a agency's asset host) and would rather paste a
 * link than re-upload every file. This is the gate those links pass through.
 *
 * Pure — no DB, no "use server" — so the browser form and the server action
 * validate identically and the rules are unit-testable.
 *
 * What we reject and why:
 *   • non-https        — the storefront is https; an http image is a mixed
 *                        -content block, so it would silently never render
 *   • javascript:/data: — script-injection and payload-smuggling vectors
 *   • localhost/private hosts — a link only the seller's own machine can
 *                        resolve looks fine to them and is broken for buyers
 *   • credentials in the URL — user:pass@host leaks the seller's secrets
 *                        into our DB and into every buyer's page source
 *
 * We deliberately do NOT require a file extension: Cloudinary, S3 signed
 * links, and most CDNs serve images from extension-less paths.
 */

export const MAX_IMAGE_URL_LENGTH = 2000;

export type ImageUrlResult = { ok: true; url: string } | { ok: false; message: string };

/** Hosts that resolve somewhere different for us than for a buyer. */
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0$|\[?::1\]?$)/i;
/** 172.16.0.0 – 172.31.255.255, the private /12 block. */
const PRIVATE_172 = /^172\.(1[6-9]|2\d|3[01])\./;

export function normalizeImageUrl(raw: string): ImageUrlResult {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: "Paste an image link first." };
  }
  if (trimmed.length > MAX_IMAGE_URL_LENGTH) {
    return { ok: false, message: "That link is too long to store." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, message: "That doesn't look like a full link — include https://" };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      message:
        parsed.protocol === "http:"
          ? "Use an https:// link — browsers block plain http images on a secure page."
          : "Only https:// image links work here.",
    };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: "Remove the username/password from the link." };
  }
  const host = parsed.hostname;
  if (PRIVATE_HOST.test(host) || PRIVATE_172.test(host)) {
    return {
      ok: false,
      message: "That link only works on your own network — buyers can't load it.",
    };
  }
  // A hostname with no dot ("http://server/img.jpg") is an intranet name.
  if (!host.includes(".")) {
    return { ok: false, message: "That link isn't a public web address." };
  }

  // Strip the fragment: it never affects what the server returns and only
  // makes duplicate detection miss.
  parsed.hash = "";
  return { ok: true, url: parsed.toString() };
}

/**
 * Parse a bulk-CSV cell of image links ("a.jpg | b.jpg" / comma-separated).
 *
 * Splits on comma, semicolon, pipe, and whitespace — but NOT on "/" or ":",
 * which are part of every URL. Returns the valid ones plus a message per
 * rejected entry so the row preview can explain itself.
 */
export function parseImageUrlsCell(
  raw: string | undefined,
  max = 10,
): { urls: string[]; errors: string[] } {
  const urls: string[] = [];
  const errors: string[] = [];
  if (!raw || raw.trim() === "") return { urls, errors };

  const seen = new Set<string>();
  for (const part of raw.split(/[\s,;|]+/)) {
    const candidate = part.trim();
    if (candidate.length === 0) continue;
    if (urls.length >= max) {
      errors.push(`Only the first ${max} image links are used.`);
      break;
    }
    const result = normalizeImageUrl(candidate);
    if (!result.ok) {
      errors.push(`${candidate}: ${result.message}`);
      continue;
    }
    if (seen.has(result.url)) continue;
    seen.add(result.url);
    urls.push(result.url);
  }
  return { urls, errors };
}
