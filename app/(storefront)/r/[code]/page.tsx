import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { GITagStampPopover } from "@/components/brand/GITagStampPopover";
import { TierBadge } from "@/components/brand/TierBadge";
import { BuyActions } from "@/components/buyer/product/BuyActions";
import { DeliveryReturns } from "@/components/buyer/product/DeliveryReturns";
import { MobileBuyBar } from "@/components/buyer/product/MobileBuyBar";
import { ProductGallery } from "@/components/buyer/product/ProductGallery";
import type { VariantOption } from "@/components/buyer/product/VariantSelector";
import { recordAmbassadorClick } from "@/lib/ambassadors/clicks";
import { effectiveResaleMargin, isValidResaleCode } from "@/lib/ambassadors/rules";
import { getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import {
  ambassadors,
  productMedia,
  products,
  productVariants,
  resaleLinks,
  sellers,
  users,
} from "@/lib/db/schema";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import { formatCurrency } from "@/lib/i18n/format";
import { resolveSupportedDestination } from "@/lib/preferences/country";
import { resolveCurrency } from "@/lib/preferences/currency";
import { deliveryEstimateFor } from "@/lib/pricing/delivery-estimate";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { getSettings } from "@/lib/settings";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { getWishlistProductIds } from "@/lib/wishlist/query";

type Params = Promise<{ code: string }>;

export const dynamic = "force-dynamic";

async function loadResale(rawCode: string) {
  const code = decodeURIComponent(rawCode).toUpperCase();
  if (!isValidResaleCode(code)) return null;
  const [row] = await db
    .select({
      linkId: resaleLinks.id,
      active: resaleLinks.active,
      marginInrMinor: resaleLinks.marginInrMinor,
      note: resaleLinks.note,
      ambassadorCode: ambassadors.code,
      ambassadorName: ambassadors.displayName,
      ambassadorStatus: ambassadors.status,
      productId: products.id,
      slug: products.slug,
      status: products.status,
      title: products.titleEn,
      description: products.descriptionEn,
      basePriceInr: products.basePriceInr,
      stockQty: products.stockQty,
      madeToOrder: products.madeToOrder,
      bulkOnly: products.bulkOnly,
      shipToCountryCodes: products.shipToCountryCodes,
      giTagCertified: products.giTagCertified,
      giTagRegion: products.giTagRegion,
      sellerId: sellers.id,
      sellerTier: sellers.tier,
      sellerBusinessName: sellers.businessName,
      sellerCity: sellers.city,
      sellerState: sellers.state,
      sellerName: users.name,
    })
    .from(resaleLinks)
    .innerJoin(ambassadors, eq(ambassadors.id, resaleLinks.ambassadorId))
    .innerJoin(products, eq(products.id, resaleLinks.productId))
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(eq(resaleLinks.code, code))
    .limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { code } = await params;
  const row = await loadResale(code);
  if (!row) return { title: "haat", robots: { index: false, follow: false } };
  return {
    title: row.title,
    description: row.note ?? `Picked by ${row.ambassadorName} — made in India, on haat.`,
    // A resale page is one person's offer of a catalogue piece: it must
    // never compete with the product page in search.
    robots: { index: false, follow: true },
    alternates: { canonical: `${siteInfo.url}/products/${row.slug}` },
    openGraph: { title: row.title, url: `${siteInfo.url}/r/${code}`, type: "website" },
  };
}

/**
 * /r/{CODE-XXXX} — an ambassador's resale page.
 *
 * The same piece as /products/{slug}, at the ambassador's price, with their
 * note. Checkout, delivery, customs and buyer protection are haat's, as
 * everywhere. If the link is paused, the ambassador inactive, the programme
 * switched off or the piece unavailable, the buyer is taken to the regular
 * product page at the regular price — a stale link never strands anyone.
 */
export default async function ResalePage({ params }: { params: Params }) {
  const { code } = await params;
  const row = await loadResale(code);
  if (!row) notFound();

  const settings = await getSettings("ambassadors");
  const usable =
    settings.enabled &&
    row.active &&
    row.ambassadorStatus === "active" &&
    row.status === "published" &&
    !row.bulkOnly &&
    row.basePriceInr !== null;
  if (!usable) {
    if (row.status === "published" && row.slug) redirect(`/products/${row.slug}`);
    notFound();
  }

  const margin = effectiveResaleMargin({
    marginInrMinor: row.marginInrMinor,
    listUnitInrMinor: row.basePriceInr ?? 0,
    maxMarginBps: settings.resaleMaxMarginBps,
  });
  const unitInr = (row.basePriceInr ?? 0) + margin;

  const profile = await getProfile();
  const [photoRows, variants, currency, wishlistIds] = await Promise.all([
    db
      .select({
        storagePath: productMedia.storagePath,
        url: productMedia.url,
        alt: productMedia.alt,
      })
      .from(productMedia)
      .where(eq(productMedia.productId, row.productId))
      .orderBy(asc(productMedia.position)),
    db
      .select({
        id: productVariants.id,
        label: productVariants.label,
        attributes: productVariants.attributes,
        priceDeltaInr: productVariants.priceDeltaInr,
        stock: productVariants.stock,
        available: productVariants.available,
      })
      .from(productVariants)
      .where(eq(productVariants.productId, row.productId))
      .orderBy(asc(productVariants.position)) as Promise<VariantOption[]>,
    resolveCurrency(),
    getWishlistProductIds(profile?.id ?? null),
  ]);
  void recordAmbassadorClick({
    code: row.ambassadorCode,
    resaleLinkId: row.linkId,
    landingPath: `/r/${code}`,
  });

  const photos = photoRows.map((p) => ({
    url: p.url ?? productPhotoPublicUrl(p.storagePath),
    alt: p.alt ?? "",
  }));
  const formattedPrice = formatCurrency(
    convertInrMinor(unitInr, currency, staticFxSnapshot()),
    currency,
    { fromMinor: true },
  );
  const makerName = sellerDisplayName({
    businessName: row.sellerBusinessName,
    personalName: row.sellerName,
  });
  const soldOut =
    variants.length === 0 && !row.madeToOrder && row.stockQty !== null && row.stockQty <= 0;
  const snapshot = {
    productId: row.productId,
    sellerId: row.sellerId,
    productTitle: row.title,
    productSlug: row.slug ?? "",
    basePriceInr: unitInr,
    primaryPhotoUrl: photos[0]?.url ?? null,
  };

  return (
    <article className="mx-auto max-w-[1280px] px-6 pt-8 pb-mobile-bar md:px-8 md:py-14 md:pb-16">
      <div className="border-mist bg-paper rounded-card mb-8 border p-4 md:p-5">
        <p className="text-label text-stone uppercase tracking-[2px]">
          Picked for you by {row.ambassadorName}
        </p>
        {row.note && <p className="font-serif text-h4 text-ink mt-1 leading-snug">“{row.note}”</p>}
      </div>

      <div className="grid gap-6 md:grid-cols-[minmax(0,58fr)_minmax(0,42fr)] md:gap-12">
        <div className="min-w-0">
          <ProductGallery photos={photos} productTitle={row.title} />
        </div>
        <div className="min-w-0 md:sticky md:top-20 md:self-start">
          <p className="text-label text-stone mb-3 uppercase tracking-[2px]">
            {makerName}
            {row.sellerCity && (
              <span className="text-stone/70">
                {" · "}
                {row.sellerCity}
                {row.sellerState ? `, ${row.sellerState}` : ""}
              </span>
            )}
          </p>
          <h1 className="font-serif text-h2 md:text-display text-ink mb-4 leading-[1.1] tracking-[-0.5px] break-words">
            {row.title}
          </h1>
          <div className="mb-6 flex flex-wrap items-center gap-2">
            <TierBadge tier={row.sellerTier} />
            {row.giTagCertified && row.giTagRegion && (
              <GITagStampPopover region={row.giTagRegion} />
            )}
          </div>
          <p className="font-serif text-h1 text-ink tabular-nums">{formattedPrice}</p>
          <p className="text-caption text-stone mt-1">
            Shipping, and any duties for your country, are shown at checkout before you pay.
          </p>

          <div id="buy-actions" className="mt-8">
            <BuyActions
              snapshot={snapshot}
              variants={variants}
              initialSaved={wishlistIds.has(row.productId)}
              isAuthenticated={profile !== null}
              productSoldOut={soldOut}
              resaleLinkId={row.linkId}
            />
          </div>

          <DeliveryReturns
            shipToCountries={row.shipToCountryCodes}
            delivery={
              await deliveryEstimateFor(await resolveSupportedDestination(), row.madeToOrder)
            }
          />

          {row.description && (
            <section className="border-mist mt-8 border-t pt-6">
              <h2 className="text-label text-stone mb-3 uppercase tracking-[2px]">
                About this piece
              </h2>
              <p className="text-body text-ink leading-relaxed whitespace-pre-line break-words">
                {row.description}
              </p>
            </section>
          )}

          <p className="text-caption text-stone mt-8 max-w-prose">
            Made by {makerName} in India and sold on haat. Payment, delivery, customs and returns
            are handled by haat, with the same buyer protection as every order.{" "}
            <Link href={`/products/${row.slug}`} className="underline underline-offset-4">
              See the piece on haat
            </Link>
            .
          </p>
        </div>
      </div>

      <MobileBuyBar
        productId={row.productId}
        sellerId={row.sellerId}
        productTitle={row.title}
        productSlug={row.slug ?? ""}
        basePriceInr={unitInr}
        primaryPhotoUrl={photos[0]?.url ?? null}
        formattedPrice={formattedPrice}
        hasVariants={variants.length > 0}
        soldOut={soldOut}
        resaleLinkId={row.linkId}
      />
    </article>
  );
}
