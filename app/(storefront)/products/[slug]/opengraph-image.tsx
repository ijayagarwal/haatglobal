import { and, asc, eq } from "drizzle-orm";
import { ImageResponse } from "next/og";
import { db } from "@/lib/db/client";
import { productMedia, products, sellers, users } from "@/lib/db/schema";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { productPhotoPublicUrl } from "@/lib/storage/product-photo-url";

/**
 * Per-product OG image — Plan P6.C084.
 *
 * Generated on demand by Next.js when a crawler requests
 * `/products/[slug]/opengraph-image`. Falls back to the default
 * site OG image when the product can't be loaded (Next.js will
 * 404 rather than render a half-cooked card).
 *
 * Layout: hero photo full-bleed left 60%, brand-restrained text
 * block on the right 40% — title in Georgia (Fraunces stand-in
 * until font bundling lands), seller line in mono, brass dot
 * mark in the top-right.
 */

// Node runtime + a day of caching: an edge route cannot be cached, so every
// crawler fetch redrew the image (CPU spent per request).
export const revalidate = 86_400;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export const alt = "haat product preview";

type Params = { slug: string };

export default async function ProductOgImage({ params }: { params: Params }) {
  const { slug } = params;

  const [row] = await db
    .select({
      id: products.id,
      title: products.titleEn,
      sellerName: users.name,
      sellerBusinessName: sellers.businessName,
      city: sellers.city,
      state: sellers.state,
      giRegion: products.giTagRegion,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(products.slug, slug), eq(products.status, "published")))
    .limit(1);

  if (!row) {
    return defaultOg();
  }

  const [photo] = await db
    .select({ storagePath: productMedia.storagePath, url: productMedia.url })
    .from(productMedia)
    .where(eq(productMedia.productId, row.id))
    .orderBy(asc(productMedia.position))
    .limit(1);
  const photoUrl = photo?.url ?? (photo ? productPhotoPublicUrl(photo.storagePath) : null);

  const sellerLabel = sellerDisplayName({
    businessName: row.sellerBusinessName,
    personalName: row.sellerName,
  });
  const location =
    row.city && row.state ? `${row.city}, ${row.state}` : (row.city ?? row.state ?? "India");

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: "#F5F1EA",
        position: "relative",
        fontFamily: "Georgia, serif",
      }}
    >
      {photoUrl && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: 720,
            height: "100%",
            display: "flex",
            backgroundImage: `url(${photoUrl})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        />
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
          top: 0,
          right: 0,
          width: 480,
          height: "100%",
          padding: 56,
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          color: "#14110C",
        }}
      >
        <div
          style={{
            fontSize: 16,
            letterSpacing: 4,
            textTransform: "uppercase",
            color: "#7A7268",
            fontFamily: "ui-monospace, monospace",
            marginBottom: 16,
          }}
        >
          {row.giRegion ?? "Made in India"}
        </div>
        <div style={{ fontSize: 42, fontWeight: 400, lineHeight: 1.1, marginBottom: 20 }}>
          {row.title}
        </div>
        <div
          style={{
            fontSize: 18,
            color: "#7A7268",
            fontFamily: "ui-monospace, monospace",
            marginBottom: 32,
          }}
        >
          {sellerLabel} · {location}
        </div>
        <div
          style={{
            fontSize: 18,
            letterSpacing: 4,
            textTransform: "uppercase",
            color: "#7A7268",
            fontFamily: "ui-monospace, monospace",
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
        India's marketplace, to the world.
      </div>
    </div>,
    { ...size },
  );
}
