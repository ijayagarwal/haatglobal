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
   * next/image — custom loader (lib/image/loader.ts).
   *
   * We do NOT use Vercel's optimizer: its quota is exhausted on this plan,
   * so every /_next/image request 402s and breaks real seller photos. The
   * custom loader serves every image at its source URL; photos are already
   * downscaled in the browser before upload (lib/image/compress.ts).
   *
   * remotePatterns is retained for documentation of the hosts we read from;
   * the custom loader bypasses that validation. `formats`/`qualities` are
   * ignored under a custom loader (the loader controls the output URL).
   */
  images: {
    loader: "custom",
    loaderFile: "./lib/image/loader.ts",
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/**" },
      { protocol: "https", hostname: "auth.haatglobal.com", pathname: "/storage/v1/**" },
      // S3 behind CloudFront once STORAGE_PROVIDER=s3 (ADR-014).
      { protocol: "https", hostname: "media.haatglobal.com", pathname: "/**" },
      { protocol: "https", hostname: "picsum.photos", pathname: "/**" },
    ],
  },
};

export default withBundleAnalyzer(nextConfig);
