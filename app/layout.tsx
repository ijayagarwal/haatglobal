import type { Metadata, Viewport } from "next";
import { Fraunces, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

/**
 * Fraunces — variable serif. Used for editorial headlines, prices, the wordmark.
 * We load weights 300-500 only; lighter weights give haat its quiet confidence.
 * Variable axes available via `variable: "--font-fraunces"`.
 */
const fraunces = Fraunces({
  // emitted as --font-fraunces-loaded; globals.css @theme aliases it to --font-fraunces
  variable: "--font-fraunces-loaded",
  subsets: ["latin"],
  weight: "variable", // full variable font (covers 300-900); we use 300-500 by class
  axes: ["opsz", "SOFT"],
  display: "swap",
});

/**
 * Inter — sans-serif. Body, UI, structured data, dashboards.
 */
const inter = Inter({
  variable: "--font-inter-loaded",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

/**
 * JetBrains Mono — code, IDs, HS codes, UTR refs, technical metadata.
 */
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono-loaded",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "haat — India's marketplace, to the world.",
    template: "%s · haat",
  },
  description:
    "A premium global marketplace for products made in India. Every seller verified, every price all-inclusive, every story honest.",
  applicationName: "haat",
  authors: [{ name: "haat" }],
  creator: "haat",
  publisher: "haat",
  metadataBase: new URL("https://haat.shop"),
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
};

export const viewport: Viewport = {
  themeColor: "#F5F1EA", // bone — matches initial canvas
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="bg-bone text-ink flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
