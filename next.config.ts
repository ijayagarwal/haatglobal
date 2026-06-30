import nextBundleAnalyzer from "@next/bundle-analyzer";
import type { NextConfig } from "next";

/**
 * Bundle analyzer — wraps the build with stats output when
 * `ANALYZE=true`. Used by `npm run analyze` to check the perf
 * budget defined in docs/perf-budgets.md: main bundle ≤200KB
 * gzipped, per-route chunks ≤80KB. P6.C022.
 */
const withBundleAnalyzer = nextBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

/**
 * Security headers — Developer Build Spec §16.1.
 *
 * HSTS · Frame-Options · nosniff · Referrer-Policy · Permissions-Policy.
 * Strict CSP with nonces is deferred to the Phase-6 security hardening pass
 * (P6.C056) — getting it right with Next 16 hydration + Tailwind + Supabase +
 * Anthropic needs nonce middleware; rushed CSP that breaks rendering is worse
 * than no CSP. Tracked in BACKLOG.
 */
const securityHeaders = [
  // HSTS — force HTTPS for one year, include subdomains. Harmless on http dev.
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  // Clickjacking — haat is never embedded in another origin.
  { key: "X-Frame-Options", value: "DENY" },
  // MIME sniffing.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Don't leak full URLs cross-origin.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Deny sensitive APIs we don't use yet; payment lights up in P4 with self.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), interest-cohort=()",
  },
  // Speed up DNS for outbound (fonts, Supabase, payment providers).
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  // The category demand hub moved inline onto /c. A config-level redirect is a
  // guaranteed edge redirect — a server-component redirect() on a statically
  // optimized page can render a 200 shell instead of redirecting.
  async redirects() {
    return [{ source: "/requests", destination: "/c", permanent: false }];
  },
  // Larger image uploads land in Phase 2 (seller product photos). The 1 MB
  // default suffices for the forms shipped today.
  experimental: {
    serverActions: {
      bodySizeLimit: "2mb",
    },
  },
  /**
   * next/image remote sources (P3.C091).
   *
   *   • {project}.supabase.co — public storage buckets (products, story,
   *     kyc) that the buyer surface reads from.
   *   • picsum.photos — placeholder hero photos used by the seed scripts
   *     until real product photography is shot.
   *
   * AVIF first, WebP second — modern browsers get the smaller format
   * automatically; older clients fall back to the upload-original. Next
   * caches the converted variants on first hit; cold-start is one
   * conversion per (src × width).
   */
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
      // Supabase custom domain — same storage, routed through auth.haatglobal.com.
      // Storage URLs generated after NEXT_PUBLIC_SUPABASE_URL flipped will use
      // this hostname; without it next/image rejects them at render time.
      {
        protocol: "https",
        hostname: "auth.haatglobal.com",
        pathname: "/storage/v1/object/public/**",
      },
      { protocol: "https", hostname: "picsum.photos", pathname: "/**" },
    ],
  },
};

export default withBundleAnalyzer(nextConfig);
