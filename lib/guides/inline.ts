/**
 * Tiny inline-link parser for guide copy.
 *
 * Authors write `[label](/path)` (or an absolute URL) inside paragraph,
 * list, intro, and FAQ-answer text. parseInline turns a string into an
 * ordered token list the renderer maps to <Link> / <a> / plain text — no
 * dangerouslySetInnerHTML, so the content can't inject markup. stripInline
 * flattens the same syntax to plain text for places that must be string-only
 * (JSON-LD answers, meta descriptions).
 *
 * Deliberately minimal: only links. No bold/italic/headings inside a line —
 * structure is expressed through the typed block model instead.
 */

export type InlineToken = { t: "text"; value: string } | { t: "link"; label: string; href: string };

// [label](href) where href has no spaces or closing paren.
const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)/g;

export function parseInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let lastIndex = 0;
  // Reset is implicit because we create a fresh RegExp state per call via
  // exec on the shared pattern; guard lastIndex by resetting first.
  LINK_RE.lastIndex = 0;
  for (let m = LINK_RE.exec(text); m !== null; m = LINK_RE.exec(text)) {
    if (m.index > lastIndex) {
      tokens.push({ t: "text", value: text.slice(lastIndex, m.index) });
    }
    tokens.push({ t: "link", label: m[1], href: m[2] });
    lastIndex = m.index + m[0].length;
  }
  if (lastIndex < text.length) {
    tokens.push({ t: "text", value: text.slice(lastIndex) });
  }
  return tokens;
}

/** Flatten inline links to their label — for string-only contexts. */
export function stripInline(text: string): string {
  return text.replace(LINK_RE, "$1");
}

/** True for an in-app path (renders via next/link rather than <a>). */
export function isInternalHref(href: string): boolean {
  return href.startsWith("/");
}
