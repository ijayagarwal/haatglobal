import type { MetadataRoute } from "next";

/**
 * Web App Manifest — emitted as /manifest.webmanifest. Plan
 * P6.C037.
 *
 * PWA basics so haat is installable on Android Chrome / iOS
 * Safari. The service worker (P6.C038) registers from the root
 * client component; the A2HS prompt (P6.C039) fires after the
 * second session so first-time visitors aren't ambushed.
 *
 * Notes:
 *
 *   • `scope: "/"` — the SW + manifest govern the whole origin;
 *     `/admin` and `/field-rep` are gated routes but still part
 *     of the same PWA.
 *   • `lang: "en-US"` + `dir: "ltr"` — declared explicitly so
 *     Chrome reads the install dialog correctly. RTL flip is a
 *     future swap when the Arabic bundle lands (Phase 2).
 *   • `categories: ["shopping", "lifestyle"]` — Google Play Store
 *     uses these for the Web APK listing.
 *   • Shortcuts — three first-party deep links so the long-press
 *     home-screen menu has something useful on Android.
 *   • Final raster icon set arrives in P6.C083; until then the
 *     SVG icon scales to any size that Chrome / iOS request.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "haat — India's marketplace, to the world.",
    short_name: "haat",
    description:
      "A premium global marketplace for products made in India. Every seller verified, every price all-inclusive, every story honest.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F5F1EA", // bone — matches initial canvas
    theme_color: "#F5F1EA",
    orientation: "portrait",
    lang: "en-US",
    dir: "ltr",
    categories: ["shopping", "lifestyle"],
    icons: [
      // Maskable + any so Android can render a safe-zoned launcher
      // icon without clipping the dot mark.
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Browse the haat",
        short_name: "Browse",
        url: "/c/handwoven-textiles",
        description: "Open the storefront category landing.",
      },
      {
        name: "Your orders",
        short_name: "Orders",
        url: "/account/orders",
        description: "Track or review your recent orders.",
      },
      {
        name: "Saved",
        short_name: "Saved",
        url: "/account/wishlist",
        description: "Pieces you've saved for later.",
      },
    ],
  };
}
