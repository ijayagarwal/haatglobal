import { ImageResponse } from "next/og";

/**
 * Apple touch icon — served at /apple-icon, picked up by Apple's
 * home-screen install flow via app/layout.tsx metadata.icons.apple.
 *
 * Matches the favicon (app/icon.tsx): bold lowercase serif "h" in
 * ink on bone, with a madder accent dot at the descender. 180×180
 * is Apple's preferred touch-icon size; iOS downscales.
 *
 * Full icon set (maskable, monochrome, splash variants) lands in
 * P6.C083. This is the minimum native-feel piece: without it, iOS
 * Safari uses a faded screenshot of the page as the home-screen icon.
 */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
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
        // Apple applies its own corner radius mask, so we keep the canvas
        // square. The tile rounding is iOS's responsibility.
      }}
    >
      <div
        style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: 168,
          fontWeight: 700,
          color: "#14110C",
          lineHeight: 1,
          letterSpacing: "-6px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginTop: -6,
        }}
      >
        h
      </div>
      <div
        style={{
          position: "absolute",
          right: 30,
          bottom: 30,
          width: 22,
          height: 22,
          borderRadius: "50%",
          background: "#8B4A3C",
        }}
      />
    </div>,
    size,
  );
}
