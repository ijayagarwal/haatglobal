/**
 * Stored-URL rewrite for the Supabase → S3 cutover (ADR-014). Pure.
 *
 * 960 rows hold absolute Supabase public-object URLs (product_media.url,
 * hero_slides, recognition_logos, order_items.photo_url_snapshot). On S3 the
 * object key is `<bucket>/<key>`, the same tail those URLs already end in, so
 * a rewrite is one prefix swap:
 *
 *   https://<ref>.supabase.co/storage/v1/object/public/products/a/b.jpg
 *   → https://media.haatglobal.com/products/a/b.jpg
 */

const PUBLIC_OBJECT_PATH = "/storage/v1/object/public/";

/** Public URL of an S3 object served through the media origin (CloudFront). */
export function s3PublicUrl(publicBaseUrl: string, bucket: string, key: string): string {
  return `${publicBaseUrl.replace(/\/+$/, "")}/${bucket}/${key}`;
}

/** The URL prefix every public object under `origin` starts with. */
export function supabasePublicPrefix(origin: string): string {
  return `${origin.replace(/\/+$/, "")}${PUBLIC_OBJECT_PATH}`;
}

/**
 * Rewrite one stored URL. Only public-object URLs on one of `fromOrigins`
 * change; anything else (external links, already-rewritten URLs, signed
 * URLs) comes back untouched.
 */
export function rewriteStoredMediaUrl(
  url: string,
  fromOrigins: readonly string[],
  publicBaseUrl: string,
): string {
  const to = `${publicBaseUrl.replace(/\/+$/, "")}/`;
  for (const origin of fromOrigins) {
    const prefix = supabasePublicPrefix(origin);
    if (url.startsWith(prefix)) return to + url.slice(prefix.length);
  }
  return url;
}
