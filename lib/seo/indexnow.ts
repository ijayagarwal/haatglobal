import "server-only";

/**
 * IndexNow — instant crawl notification for Bing, Yandex, and the shared
 * IndexNow network. When a product is published (or other indexable content
 * changes), we POST the URL to the IndexNow endpoint, which fans it out to
 * participating engines so the new page is discovered in minutes rather than
 * waiting for the next scheduled crawl.
 *
 * The key is public by design: it's served verbatim at
 * `/{INDEXNOW_KEY}.txt` (app/<key>.txt/route.ts) so the engines can confirm
 * we own the host. Rotating it = change the constant + rename that route.
 *
 * Best-effort: a failed ping never affects the publish path.
 */

import { siteInfo } from "@/lib/site-info";

/** Public ownership key, also served at `/{INDEXNOW_KEY}.txt`. */
export const INDEXNOW_KEY = "a3f9c1e7b5d24608a9c3e1f7b2d5486c";

const ENDPOINT = "https://api.indexnow.org/indexnow";

export type IndexNowPayload = {
  host: string;
  key: string;
  keyLocation: string;
  urlList: string[];
};

/**
 * Build the IndexNow request body for a set of URLs. Pure + deterministic
 * (host/key/keyLocation come from siteInfo); non-https URLs are dropped so
 * we never submit a localhost/dev URL. Exported for testing.
 */
export function buildIndexNowPayload(urls: string[]): IndexNowPayload {
  return {
    host: new URL(siteInfo.url).host,
    key: INDEXNOW_KEY,
    keyLocation: `${siteInfo.url}/${INDEXNOW_KEY}.txt`,
    urlList: urls.filter((u) => u.startsWith("https://")),
  };
}

/**
 * Notify IndexNow of changed URLs. No-op outside production (so dev/test
 * never pings) and when there's nothing valid to submit. Never throws.
 */
export async function pingIndexNow(urls: string[]): Promise<void> {
  // Lazy-import so the pure buildIndexNowPayload (and its tests) don't pull
  // the validated env at module load.
  const { env } = await import("@/lib/env");
  if (env.NODE_ENV !== "production") return;
  const payload = buildIndexNowPayload(urls);
  if (payload.urlList.length === 0) return;
  try {
    await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    console.error("indexnow ping failed", e);
  }
}
