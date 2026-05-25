/**
 * haat / fonts
 *
 * Centralised next/font loaders. layout.tsx and any future surface that needs
 * fonts (OG image generation, email templates rendered to PNG) imports from
 * here.
 *
 * CSS variables emitted:
 *   --font-fraunces-loaded    (variable-axis Fraunces)
 *   --font-inter-loaded       (Inter, weights 400-700)
 *   --font-mono-loaded        (JetBrains Mono, weights 400-500)
 *
 * The bare names `--font-fraunces`, `--font-inter`, `--font-mono` are aliased
 * to these in app/globals.css @theme so Tailwind utilities like font-fraunces
 * resolve consistently.
 *
 * Design System v2 §06.
 */

import { Fraunces, Inter, JetBrains_Mono } from "next/font/google";

/**
 * Fraunces — variable serif. Editorial headlines, prices, the wordmark.
 * We use weights 300-500 by class; loading the full variable font is
 * smaller-network than loading three static cuts and keeps fluid weights
 * available if motion or hover effects need them.
 */
export const fraunces = Fraunces({
  variable: "--font-fraunces-loaded",
  subsets: ["latin"],
  weight: "variable",
  axes: ["opsz", "SOFT"],
  display: "swap",
});

/**
 * Inter — sans-serif. Body, UI, structured data, dense dashboards.
 */
export const inter = Inter({
  variable: "--font-inter-loaded",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

/**
 * JetBrains Mono — code, IDs, HS codes, UTR refs, technical metadata.
 */
export const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono-loaded",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

/** Space-joined CSS variable class string for the <html> tag. */
export const fontVariables = [fraunces.variable, inter.variable, jetbrainsMono.variable].join(" ");
