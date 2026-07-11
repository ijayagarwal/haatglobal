"use client";

/**
 * Custom next/image loader.
 *
 * Vercel's image optimizer is over quota on this plan — every /_next/image
 * request returns HTTP 402 (OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED),
 * which broke every real seller photo across the storefront (the raw
 * Supabase URL is fine; only the optimizer 402s). We route Supabase-hosted
 * images through Supabase's OWN on-the-fly transformer instead: the same
 * CDN the originals already live on, with its own resize + quality, free of
 * Vercel's optimizer. Everything else (committed static assets under
 * /public, picsum placeholders) is served as-is at its source URL.
 *
 * If Supabase image transformations are ever disabled for the project, swap
 * the render path back to the plain public object path — the originals
 * still load, just unresized.
 */

// Public object path segment on Supabase Storage.
const PUBLIC_SEG = "/storage/v1/object/public/";
// Supabase's on-the-fly image transformer (resize + re-encode).
const RENDER_SEG = "/storage/v1/render/image/public/";
// Supabase caps transform dimensions at 2500px.
const MAX_DIM = 2500;

type LoaderArgs = { src: string; width: number; quality?: number };

export default function haatImageLoader({ src, width, quality }: LoaderArgs): string {
  const i = src.indexOf(PUBLIC_SEG);
  if (i !== -1 && (src.includes(".supabase.co") || src.includes("auth.haatglobal.com"))) {
    const base = src.slice(0, i);
    const objectPath = src.slice(i + PUBLIC_SEG.length);
    const w = Math.min(Math.max(Math.round(width), 1), MAX_DIM);
    const q = quality ?? 70;
    return `${base}${RENDER_SEG}${objectPath}?width=${w}&quality=${q}`;
  }
  // Local + non-Supabase hosts: no Vercel optimizer, serve the source.
  return src;
}
