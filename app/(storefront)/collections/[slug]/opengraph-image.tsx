import { and, eq, isNotNull, lte } from "drizzle-orm";
import { ImageResponse } from "next/og";
import { db } from "@/lib/db/client";
import { collections } from "@/lib/db/schema";

/**
 * Per-collection OG image — Plan P6.C084.
 *
 * Magazine-cover treatment: hero photo full-bleed with a dark
 * gradient overlay, the kicker + collection name set in the
 * lower half. Falls back to the bone canvas + collection name
 * if no hero image is set so an editor still gets a usable card.
 */

// Node runtime + a day of caching: an edge route cannot be cached, so every
// crawler fetch redrew the image (CPU spent per request).
export const revalidate = 86_400;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export const alt = "haat collection preview";

type Params = { slug: string };

export default async function CollectionOgImage({ params }: { params: Params }) {
  const { slug } = params;

  const [collection] = await db
    .select({
      nameEn: collections.nameEn,
      kicker: collections.kicker,
      heroImageUrl: collections.heroImageUrl,
      heroOverlayTint: collections.heroOverlayTint,
    })
    .from(collections)
    .where(
      and(
        eq(collections.slug, slug),
        isNotNull(collections.publishedAt),
        lte(collections.publishedAt, new Date()),
      ),
    )
    .limit(1);

  if (!collection) {
    return defaultOg();
  }

  const photoUrl = collection.heroImageUrl;
  const tint = collection.heroOverlayTint ?? "#EEEAE0";

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        background: photoUrl ? "#14110C" : tint,
        fontFamily: "Georgia, serif",
        color: photoUrl ? "#F5F1EA" : "#14110C",
      }}
    >
      {photoUrl && (
        <>
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              backgroundImage: `url(${photoUrl})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              background: "linear-gradient(to top, rgba(20,17,12,0.85), rgba(20,17,12,0.15))",
            }}
          />
        </>
      )}
      <div
        style={{
          position: "absolute",
          top: 56,
          right: 56,
          width: 14,
          height: 14,
          borderRadius: 9999,
          background: "#A88B5C",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          padding: 80,
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
        }}
      >
        <div
          style={{
            fontSize: 18,
            letterSpacing: 4,
            textTransform: "uppercase",
            opacity: 0.8,
            fontFamily: "ui-monospace, monospace",
            marginBottom: 24,
          }}
        >
          {collection.kicker ?? "Collection"}
        </div>
        <div
          style={{
            fontSize: 92,
            fontWeight: 400,
            lineHeight: 1.0,
            letterSpacing: -2,
            maxWidth: 960,
          }}
        >
          {collection.nameEn}
        </div>
        <div
          style={{
            fontSize: 22,
            marginTop: 32,
            letterSpacing: 4,
            textTransform: "uppercase",
            fontFamily: "ui-monospace, monospace",
            opacity: 0.7,
          }}
        >
          haat
        </div>
      </div>
    </div>,
    { ...size },
  );
}

function defaultOg() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        padding: 80,
        background: "#F5F1EA",
        color: "#14110C",
        fontFamily: "Georgia, serif",
      }}
    >
      <div style={{ fontSize: 220, fontWeight: 300, lineHeight: 0.95, letterSpacing: -12 }}>
        haat
      </div>
      <div style={{ fontSize: 32, color: "#7A7268", marginTop: 16, fontStyle: "italic" }}>
        India Collections
      </div>
    </div>,
    { ...size },
  );
}
