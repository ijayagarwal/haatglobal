/**
 * Default OG image at /opengraph-image. Used wherever a page doesn't define
 * its own. 1200x630 — standard for Twitter, LinkedIn, Facebook, Slack.
 *
 * Rendered via ImageResponse (Node runtime, cached a day). System-fallback fonts at MVP;
 * Fraunces will be bundled in P6.C084 when we generate per-page OG cards.
 */

import { ImageResponse } from "next/og";
import { siteInfo } from "@/lib/site-info";

// Node runtime + a day of caching: an edge route cannot be cached, so every
// crawler fetch redrew the image (CPU spent per request).
export const revalidate = 86_400;
export const alt = "haat — India's marketplace, to the world.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        padding: "80px",
        backgroundColor: "#F5F1EA",
        color: "#14110C",
        fontFamily: "Georgia, serif",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 80,
          left: 80,
          width: 16,
          height: 16,
          borderRadius: 9999,
          backgroundColor: "#8B4A3C",
        }}
      />
      <div style={{ fontSize: 220, fontWeight: 300, lineHeight: 0.95, letterSpacing: -12 }}>
        haat
      </div>
      <div
        style={{
          fontSize: 36,
          marginTop: 24,
          fontStyle: "italic",
          color: "#7A7268",
          maxWidth: 800,
        }}
      >
        India's marketplace, to the world.
      </div>
      <div
        style={{
          position: "absolute",
          bottom: 56,
          right: 80,
          fontSize: 18,
          letterSpacing: 4,
          textTransform: "uppercase",
          color: "#7A7268",
          fontFamily: "ui-monospace, monospace",
        }}
      >
        {siteInfo.domain}
      </div>
    </div>,
    { ...size },
  );
}
