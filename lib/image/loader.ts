"use client";

/**
 * Custom next/image loader.
 *
 * We do NOT run either optimizer at request time:
 *   • Vercel's is over quota on this plan (every /_next/image 402s).
 *   • Supabase's on-the-fly transformer is metered too, and the account
 *     hit that limit — so we no longer route through it.
 *
 * Instead, product photos are downscaled + compressed ONCE in the browser
 * before upload (lib/image/compress.ts), so the stored original is already
 * web-sized. This loader therefore serves every image at its source URL
 * as-is — zero per-request transform cost, nothing to run out of.
 *
 * If we later add a paid optimizer back, this is the single place to route
 * Supabase URLs through it again.
 */

type LoaderArgs = { src: string; width: number; quality?: number };

export default function haatImageLoader({ src }: LoaderArgs): string {
  return src;
}
