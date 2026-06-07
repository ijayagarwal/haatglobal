import { ImageResponse } from "next/og";

/**
 * Browser favicon — served at /icon, picked up by Next.js as
 * the default `<link rel="icon">`. Plan P6.C083.
 *
 * Renders the haat dot mark at 64×64 (browser tabs request this
 * size for high-DPI screens, downscale to 32 / 16 themselves).
 * The mark mirrors apple-icon.tsx so the install icon + favicon
 * are visually identical.
 *
 * SVG version stays at /public/icon.svg for surfaces that prefer
 * it (manifest, OG). This route hands browsers a PNG without
 * shipping a raster asset to git.
 */
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        background: "#F5F1EA",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          display: "flex",
          position: "relative",
          width: 52,
          height: 52,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            background: "#14110C",
          }}
        />
        <div
          style={{
            position: "absolute",
            right: 6,
            bottom: 6,
            width: 14,
            height: 14,
            borderRadius: "50%",
            background: "#8B4A3C",
          }}
        />
      </div>
    </div>,
    size,
  );
}
