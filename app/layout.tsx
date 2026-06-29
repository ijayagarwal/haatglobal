import type { Metadata, Viewport } from "next";
import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";
import { CartHydrator } from "@/components/cart/CartHydrator";
import { PwaInstallPrompt } from "@/components/shared/PwaInstallPrompt";
import { RouteProgress } from "@/components/shared/RouteProgress";
import { Toaster } from "@/components/ui/Toaster";
import { env } from "@/lib/env";
import { fontVariables } from "@/lib/fonts";
import { siteInfo } from "@/lib/site-info";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "haat — India's marketplace, to the world.",
    template: "%s · haat",
  },
  description:
    "A premium global marketplace for products made in India. Every seller verified, every price all-inclusive, every story honest.",
  applicationName: "haat",
  authors: [{ name: siteInfo.brandName }],
  creator: siteInfo.brandName,
  publisher: siteInfo.legalName,
  metadataBase: new URL(siteInfo.url),
  openGraph: {
    type: "website",
    siteName: "haat",
    title: "haat — India's marketplace, to the world.",
    description: "A premium global marketplace for products made in India.",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "haat — India's marketplace, to the world.",
  },
  robots: {
    index: true,
    follow: true,
  },
  // Search-engine ownership verification (Google Search Console / Bing).
  // Tags render only when the matching env var is set — DNS verification is
  // an alternative that needs none of this. `other` carries Bing's tag name.
  verification: {
    google: env.GOOGLE_SITE_VERIFICATION,
    other: env.BING_SITE_VERIFICATION ? { "msvalidate.01": env.BING_SITE_VERIFICATION } : {},
  },
  // Installed-PWA shell on iOS. `capable: true` removes Safari chrome
  // when the buyer opens haat from their home screen; `statusBarStyle:
  // "default"` keeps the bone canvas honest (a translucent black bar
  // would dim the top strip). Android Chrome picks up the same intent
  // through `display: "standalone"` in app/manifest.ts.
  appleWebApp: {
    capable: true,
    title: "haat",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icon.svg",
    // Apple's home-screen icon. Served by app/apple-icon.tsx so we
    // don't ship a binary PNG until the full icon set lands in
    // P6.C083; the route renders the haat dot mark at 180×180.
    apple: "/apple-icon",
  },
};

export const viewport: Viewport = {
  themeColor: "#F5F1EA", // bone — matches initial canvas
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  // viewport-fit=cover is the iOS Safari opt-in for env(safe-area-inset-*).
  // Without it, fixed bottom bars (mobile cart/checkout/buy bars) sit
  // behind the home indicator and taps land on the wrong target. The
  // safe-area-aware utility classes in globals.css are no-ops until this
  // is set, so this line is the foundation everything else stands on.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${fontVariables} h-full antialiased`}>
      {/*
       * overflow-x-clip on the body is the document-level guard against
       * horizontal overflow on mobile. Critical choice: `clip`, NOT
       * `hidden`. overflow-x:hidden forces overflow-y to `auto`, which
       * turns the body into a scroll container and breaks every
       * position:sticky descendant (the product purchase column sticks to
       * the body instead of the viewport). overflow-x:clip changes
       * nothing about overflow-y and creates no scroll container, so
       * sticky keeps working while any stray horizontal overflow (a long
       * unbroken token, a full-bleed carousel) is clipped at the viewport
       * edge instead of stretching the whole document into a narrow strip.
       * Page content still wraps correctly via min-w-0 / break-words on
       * the flex + grid children — this is the safety net, not the
       * primary mechanism.
       */}
      <body className="bg-bone text-ink font-sans flex min-h-full flex-col overflow-x-clip">
        <RouteProgress />
        {children}
        <CartHydrator />
        <Toaster />
        <PwaInstallPrompt />
        {/* GA4 — only renders when a measurement id is configured. */}
        {env.NEXT_PUBLIC_GA_MEASUREMENT_ID && (
          <GoogleAnalytics gaId={env.NEXT_PUBLIC_GA_MEASUREMENT_ID} />
        )}
      </body>
    </html>
  );
}
