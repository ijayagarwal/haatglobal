import type { Metadata, Viewport } from "next";
import { CartHydrator } from "@/components/cart/CartHydrator";
import { Toaster } from "@/components/ui/Toaster";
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
    <html lang="en" className={`${fontVariables} h-full antialiased`}>
      <body className="bg-bone text-ink font-sans flex min-h-full flex-col">
        {children}
        <CartHydrator />
        <Toaster />
      </body>
    </html>
  );
}
