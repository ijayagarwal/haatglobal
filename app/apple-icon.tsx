import { ImageResponse } from "next/og";

/**
 * Apple touch icon — served at /apple-icon, picked up by Apple's
 * home-screen install flow via app/layout.tsx metadata.icons.apple.
 *
 * Renders the haat dot mark (Design System v2 §04): ink circle with the
 * madder accent dot. 180×180 is Apple's preferred touch-icon size; iOS
 * downscales to whatever the device + display density needs.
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
      }}
    >
      <div
        style={{
          // Satori (the engine behind ImageResponse) requires explicit
          // display on every element with >1 child, even when children
          // are absolutely positioned. Without this the production
          // build fails with a prerender error on /apple-icon.
          display: "flex",
          position: "relative",
          width: 144,
          height: 144,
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
            right: 16,
            bottom: 16,
            width: 36,
            height: 36,
            borderRadius: "50%",
            background: "#8B4A3C",
          }}
        />
      </div>
    </div>,
    size,
  );
}
