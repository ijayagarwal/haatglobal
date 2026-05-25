import type { MetadataRoute } from "next";

/**
 * Web App Manifest — emitted as /manifest.webmanifest.
 *
 * PWA basics so haat is installable on Android Chrome / iOS Safari. Full icon
 * set + service worker land in P6.C037-C040.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "haat",
    short_name: "haat",
    description: "India's marketplace, to the world.",
    start_url: "/",
    display: "standalone",
    background_color: "#F5F1EA", // bone — matches canvas
    theme_color: "#F5F1EA",
    orientation: "portrait",
    icons: [
      // Placeholder; final icon set arrives in P6.C083
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
