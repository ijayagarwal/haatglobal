import { ImageResponse } from "next/og";

/**
 * Browser favicon — served at /icon, picked up by Next.js as
 * the default `<link rel="icon">`. Plan P6.C083.
 *
 * The mark: a bold lowercase serif "h" — a single Fraunces-styled
 * letterform that mirrors the wordmark at a glyph level. Ink on a
 * bone tile, with a small madder dot tucked at the descender base
 * as a quiet brand accent. Reads cleanly down to 16×16 in browser
 * tabs because the letterform is bold and the colour contrast is
 * high.
 *
 * Why a letter, not the dot mark: a single abstract dot reads
 * generic at favicon scale. A serif "h" carries the brand DNA
 * (Fraunces, lowercase, ink) into the same 32px square where
 * users actually look for the tab identity.
 *
 * Stays inside the brand palette — ink on bone with a madder dot.
 * Brass is reserved for the GI Tag stamp and is intentionally
 * absent here.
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
        // Subtle rounded square — softens the tile without becoming a pill.
        borderRadius: "12px",
      }}
    >
      {/* The "h" letterform — Georgia is the closest universally-available
          serif to Fraunces's editorial feel and renders crisply at small
          sizes in Edge runtime. */}
      <div
        style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: 60,
          fontWeight: 700,
          color: "#14110C",
          lineHeight: 1,
          letterSpacing: "-2px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          // Optical centring — the "h"'s vertical balance sits a touch
          // below true centre.
          marginTop: -2,
        }}
      >
        h
      </div>
      {/* Madder accent dot at lower right — same beat the wordmark uses to
          terminate the dotmark. Quiet, brand-keyed, never decorative. */}
      <div
        style={{
          position: "absolute",
          right: 10,
          bottom: 10,
          width: 8,
          height: 8,
          borderRadius: "50%",
          background: "#8B4A3C",
        }}
      />
    </div>,
    size,
  );
}
