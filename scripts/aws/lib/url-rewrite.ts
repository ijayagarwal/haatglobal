/**
 * Stored-URL rewrite plan for the cutover (ADR-014). Pure; the prefix swap
 * itself is lib/integrations/storage/urls.ts, used as is, so the app and the
 * migration agree on what a rewritten URL looks like.
 *
 * The tail after /storage/v1/object/public/ is kept byte for byte: a stored
 * URL that was percent-encoded stays percent-encoded (CloudFront and S3
 * decode it to the same key), and one with raw characters stays raw.
 */

import { rewriteStoredMediaUrl } from "../../../lib/integrations/storage/urls";

/** The five columns that hold absolute Supabase public-object URLs (measured 2026-11-03). */
export const REWRITE_COLUMNS = [
  { table: "product_media", column: "url" },
  { table: "hero_slides", column: "media_url" },
  { table: "hero_slides", column: "mobile_media_url" },
  { table: "recognition_logos", column: "href" },
  { table: "order_items", column: "photo_url_snapshot" },
] as const;

/** For verify-db --exclude-columns rewritten. */
export const REWRITTEN_COLUMN_KEYS = REWRITE_COLUMNS.map((c) => `${c.table}.${c.column}`);

/**
 * Postgres ARE patterns (matched case-insensitively) that mean a Supabase
 * reference survived. `\y` is a word boundary, so supabase.co matches but
 * supabase.com (a recognition logo's link) does not.
 */
export const REMAINING_PATTERNS = ["supabase\\.co\\y", "auth\\.haatglobal\\.com/storage"];

/** The same test in JavaScript, for reporting samples. */
export function looksLikeSupabaseReference(text: string): boolean {
  return /supabase\.co\b/i.test(text) || /auth\.haatglobal\.com\/storage/i.test(text);
}

export type RewriteRow = { pk: string; value: string | null };

export type RewritePlan = {
  changes: Array<{ pk: string; from: string; to: string }>;
  /** Already under the media base (a re-run, or written after cutover). */
  alreadyMedia: number;
  /** Non-null values left alone: relative paths, external links. */
  untouched: number;
  nulls: number;
};

export function planRewrite(
  rows: readonly RewriteRow[],
  fromOrigins: readonly string[],
  publicBaseUrl: string,
): RewritePlan {
  const base = `${publicBaseUrl.replace(/\/+$/, "")}/`;
  const plan: RewritePlan = { changes: [], alreadyMedia: 0, untouched: 0, nulls: 0 };
  for (const row of rows) {
    if (row.value === null) {
      plan.nulls++;
      continue;
    }
    const next = rewriteStoredMediaUrl(row.value, fromOrigins, publicBaseUrl);
    if (next !== row.value) plan.changes.push({ pk: row.pk, from: row.value, to: next });
    else if (row.value.startsWith(base)) plan.alreadyMedia++;
    else plan.untouched++;
  }
  return plan;
}
