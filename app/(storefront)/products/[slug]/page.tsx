import { and, asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExportReadinessScore } from "@/components/brand/ExportReadinessScore";
import { GITagStamp } from "@/components/brand/GITagStamp";
import { PriceBlock } from "@/components/brand/PriceBlock";
import { TierBadge } from "@/components/brand/TierBadge";
import { ShareButton } from "@/components/buyer/product/ShareButton";
import { db } from "@/lib/db/client";
import { productMedia, products, sellerStories, sellers, users } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/i18n/format";
import { computeExportReadinessScore, ersBreakdownForUi } from "@/lib/listing/export-readiness";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";

type Params = Promise<{ slug: string }>;

async function loadProduct(slug: string) {
  const [row] = await db
    .select({
      product: products,
      sellerName: users.name,
      sellerBusinessName: sellers.businessName,
      sellerTier: sellers.tier,
      sellerCity: sellers.city,
      sellerState: sellers.state,
      sellerStorySlug: sellerStories.slug,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .leftJoin(sellerStories, eq(sellerStories.sellerId, sellers.id))
    .where(and(eq(products.slug, slug), eq(products.status, "published")))
    .limit(1);
  return row;
}

async function loadPhotos(productId: string) {
  const rows = await db
    .select({
      storagePath: productMedia.storagePath,
      url: productMedia.url,
      alt: productMedia.alt,
    })
    .from(productMedia)
    .where(eq(productMedia.productId, productId))
    .orderBy(asc(productMedia.position));
  return rows.map((r) => ({
    url: r.url ?? productPhotoPublicUrl(r.storagePath),
    alt: r.alt ?? "",
  }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const row = await loadProduct(slug);
  if (!row) return { title: "Product" };
  const { product } = row;
  const photos = await loadPhotos(product.id);
  const hero = photos[0]?.url ?? null;
  const description = product.descriptionEn
    ? product.descriptionEn.slice(0, 200)
    : `Made in India by hand. One artisan, one workshop, one honest price.`;
  const canonical = `${siteInfo.url}/products/${product.slug}`;

  return {
    title: product.titleEn,
    description,
    alternates: { canonical },
    openGraph: {
      title: product.titleEn,
      description,
      url: canonical,
      type: "website",
      images: hero ? [{ url: hero, alt: product.titleEn }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: product.titleEn,
      description,
      images: hero ? [hero] : undefined,
    },
  };
}

/**
 * Public product detail page — minimum viable buyer-facing view.
 *
 * The full Design System §09 B-02 layout (sticky purchase column, variant
 * pickers, artisan story card, "more from seller", "you might also love")
 * lands in P3.C006-020. This stretch ships what the spec needs to verify
 * end-to-end at P2 exit: a published listing is reachable at its slug,
 * the price + photo + seller + trust signals render, and the URL can be
 * shared.
 */
export default async function PublicProductPage({ params }: { params: Params }) {
  const { slug } = await params;
  const row = await loadProduct(slug);
  if (!row) notFound();

  const { product, sellerName, sellerBusinessName, sellerTier, sellerStorySlug } = row;
  const photos = await loadPhotos(product.id);
  const displaySellerName = sellerName ?? sellerBusinessName ?? "Artisan";
  const shareUrl = `${siteInfo.url}/products/${product.slug}`;

  const formattedInr = formatCurrency(product.basePriceInr ?? 0, "INR", {
    hideDecimals: true,
  });

  return (
    <article className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-16">
      <div className="grid gap-10 md:grid-cols-[minmax(0,58fr)_minmax(0,42fr)]">
        {/* Gallery */}
        <div className="flex flex-col gap-3">
          {photos.length === 0 ? (
            <div className="border-mist bg-bone-d aspect-[4/5] flex items-center justify-center rounded-card border">
              <span className="text-stone text-caption">No photo</span>
            </div>
          ) : (
            photos.map((p, i) => (
              <figure
                // biome-ignore lint/suspicious/noArrayIndexKey: photo URLs may repeat across rows during draft churn — index disambiguates safely for a tiny list
                key={`${p.url}-${i}`}
                className="border-mist bg-paper aspect-[4/5] overflow-hidden rounded-card border"
              >
                {/* biome-ignore lint/performance/noImgElement: Supabase Storage public URL, Next/Image needs remote pattern wiring (P6) */}
                <img
                  src={p.url}
                  alt={p.alt}
                  className="h-full w-full object-cover"
                  loading={i === 0 ? "eager" : "lazy"}
                />
              </figure>
            ))
          )}
        </div>

        {/* Purchase column */}
        <div className="md:sticky md:top-6 md:self-start">
          <p className="text-label text-stone mb-3 uppercase tracking-[2px]">
            {sellerStorySlug ? (
              <Link
                href={`/sellers/${sellerStorySlug}`}
                className="text-stone hover:text-ink underline-offset-4 hover:underline"
              >
                {displaySellerName}
              </Link>
            ) : (
              displaySellerName
            )}
            {row.sellerCity && (
              <span className="text-stone/70">
                {" · "}
                {row.sellerCity}
                {row.sellerState ? `, ${row.sellerState}` : ""}
              </span>
            )}
          </p>

          <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px] mb-5">
            {product.titleEn}
          </h1>

          <div className="mb-6 flex flex-wrap items-center gap-2">
            <TierBadge tier={sellerTier} />
            {product.giTagCertified && product.giTagRegion && (
              <GITagStamp region={product.giTagRegion} />
            )}
            {typeof product.exportReadinessScore === "number" && (
              <ExportReadinessScore
                score={product.exportReadinessScore}
                breakdown={ersBreakdownForUi(
                  computeExportReadinessScore({
                    titleEn: product.titleEn,
                    descriptionEn: product.descriptionEn,
                    hsCode: product.hsCode,
                    weightG: product.weightG,
                    lengthCm: product.lengthCm,
                    widthCm: product.widthCm,
                    heightCm: product.heightCm,
                    basePriceInr: product.basePriceInr,
                    categoryId: product.categoryId,
                    giTagCertified: product.giTagCertified,
                    giTagRegion: product.giTagRegion,
                    shipToCountryCodes: product.shipToCountryCodes,
                    photoCount: photos.length,
                    searchTags: product.aiMetadata?.searchTags,
                  }).breakdown,
                )}
              />
            )}
          </div>

          <PriceBlock formattedPrice={formattedInr} size="lg" inclusive />

          {product.descriptionEn && (
            <p className="text-body text-ink mt-8 leading-relaxed whitespace-pre-line">
              {product.descriptionEn}
            </p>
          )}

          <div className="mt-10 flex flex-wrap items-center gap-3">
            <ShareButton url={shareUrl} title={product.titleEn} />
            <p className="text-caption text-stone">Add-to-cart + checkout land in Phase 3.</p>
          </div>
        </div>
      </div>
    </article>
  );
}
