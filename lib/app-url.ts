import "server-only";

/**
 * Absolute URL on the site's public origin (NEXT_PUBLIC_APP_URL), for
 * redirects built in route handlers.
 *
 * Never derive the origin from the incoming request: on the AWS host the app
 * sits behind an HTTPS proxy and sees itself as http://localhost:3000, so
 * request.nextUrl.origin turned the post-sign-in redirect into a localhost
 * link (Google sign-in landed on localhost, 2026-11-14). `path` must already
 * be a same-site path (safeInternalPath).
 */

import { env } from "@/lib/env";

export function appUrl(path: string): string {
  return new URL(path, env.NEXT_PUBLIC_APP_URL).toString();
}
