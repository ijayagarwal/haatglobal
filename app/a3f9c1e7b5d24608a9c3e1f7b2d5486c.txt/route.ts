import { INDEXNOW_KEY } from "@/lib/seo/indexnow";

/**
 * IndexNow key file — served verbatim at `/{INDEXNOW_KEY}.txt`.
 *
 * IndexNow engines fetch this to confirm we own the host before accepting
 * our URL submissions. The filename (this folder) IS the key, per spec, and
 * the body must be exactly the key string. Keep in sync with INDEXNOW_KEY.
 */
export const dynamic = "force-static";

export function GET() {
  return new Response(INDEXNOW_KEY, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
