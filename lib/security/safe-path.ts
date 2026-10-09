/**
 * Safe internal redirect targets — for any `?next=` / `?to=` the user can
 * edit. Pure + client-safe.
 *
 * "Starts with /" is not enough: `//evil.com` and `/\evil.com` both start
 * with a slash, and a browser reads them as another host. Anything that
 * isn't a plain same-site path collapses to "/".
 */
export function safeInternalPath(raw: string | null | undefined, fallback = "/"): string {
  if (typeof raw !== "string" || raw.length === 0) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  // Control characters (CR/LF, tab, NUL) have no business in a path and can
  // smuggle a different target past a naive check.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;
  return raw.slice(0, 500);
}
