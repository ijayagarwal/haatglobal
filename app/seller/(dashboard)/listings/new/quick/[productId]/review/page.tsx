import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ListingReviewForm } from "@/components/seller/ListingReviewForm";
import { ListingStepper } from "@/components/seller/ListingStepper";
import { PhotoUploader } from "@/components/seller/PhotoUploader";
import { VariantsEditor } from "@/components/seller/VariantsEditor";
import { requireSeller } from "@/lib/auth/session";
import { loadSubcategoryMap } from "@/lib/categories/subcategory-registry";
import { db } from "@/lib/db/client";
import { categories, productMedia, products, sellers } from "@/lib/db/schema";
import { fromCm, isDimensionUnit, isWeightUnit } from "@/lib/listing/measurements";
import { effectiveSellerPrice } from "@/lib/pricing/markup";
import { loadVariantEditorRows } from "@/lib/seller/variant-actions";
import { currentMarkupBps } from "@/lib/settings";
import { productPhotoPublicUrl } from "@/lib/storage/products";

type Params = Promise<{ productId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata = { title: "Review your listing" };

/**
 * The listing editor — review step of the Quick flow AND the manual
 * (detailed) editor AND the edit surface for existing listings.
 *
 * Quick flow arrives here after AI generation; ?flow=manual arrives
 * straight from the method-choice screen (or the listings table) with an
 * untouched draft, fills everything by hand. The page covers the full
 * surface either way: photos, category, copy, price, logistics fields,
 * and the variants + inventory editor.
 *
 * If the AI flagged the product as restricted, the page leads with an
 * amber banner and disables the Publish CTA. The same gate is enforced
 * server-side inside publishListing.
 */
export default async function ReviewStepPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const [{ productId }, sp] = await Promise.all([params, searchParams]);
  const manual = sp.flow === "manual";

  // Ownership gate — the editor is the seller's own surface.
  const profile = await requireSeller(`/seller/listings/new/quick/${productId}/review`);

  const [row] = await db
    .select({
      id: products.id,
      titleEn: products.titleEn,
      descriptionEn: products.descriptionEn,
      hsCode: products.hsCode,
      weightG: products.weightG,
      weightValue: products.weightValue,
      weightUnit: products.weightUnit,
      dimensionUnit: products.dimensionUnit,
      lengthCm: products.lengthCm,
      widthCm: products.widthCm,
      heightCm: products.heightCm,
      basePriceInr: products.basePriceInr,
      sellerPriceInr: products.sellerPriceInr,
      stockQty: products.stockQty,
      madeToOrder: products.madeToOrder,
      categoryId: products.categoryId,
      subcategorySlug: products.subcategorySlug,
      customCategory: products.customCategory,
      sellerNote: products.sellerNote,
      giTagCertified: products.giTagCertified,
      giTagRegion: products.giTagRegion,
      rfqEnabled: products.rfqEnabled,
      bulkOnly: products.bulkOnly,
      rfqMinQty: products.rfqMinQty,
      restrictedGoodsFlag: products.restrictedGoodsFlag,
      flaggedReasons: products.flaggedReasons,
      aiMetadata: products.aiMetadata,
      status: products.status,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.id, productId), eq(sellers.userId, profile.id)))
    .limit(1);

  if (!row) {
    redirect("/seller/listings");
  }

  const isUntitled = !row.titleEn || row.titleEn === "Untitled draft";
  // Quick flow with no AI output yet → bounce to generation. Manual flow
  // edits the blank draft right here.
  if (isUntitled && !manual) {
    redirect(`/seller/listings/new/quick/${productId}/generate`);
  }

  const [photoRows, categoryRows, variantRows] = await Promise.all([
    db
      .select({
        id: productMedia.id,
        storagePath: productMedia.storagePath,
        url: productMedia.url,
      })
      .from(productMedia)
      .where(eq(productMedia.productId, productId))
      .orderBy(asc(productMedia.position)),
    db
      .select({ slug: categories.slug, nameEn: categories.nameEn })
      .from(categories)
      .where(eq(categories.active, true))
      .orderBy(asc(categories.position)),
    loadVariantEditorRows(productId),
  ]);

  // Shelves merged server-side (curated + admin-approved seller proposals) so
  // the picker reflects approvals without a deploy.
  const shelvesByCategory = await loadSubcategoryMap(categoryRows.map((c) => c.slug));

  const photos = photoRows.map((p) => ({
    id: p.id,
    path: p.storagePath,
    publicUrl: p.url ?? productPhotoPublicUrl(p.storagePath),
  }));
  const heroPhotoUrl = photos[0]?.publicUrl ?? null;

  // Resolve the slug for the product's current category id so the picker
  // pre-selects it.
  let categorySlug: string | undefined;
  if (row.categoryId) {
    const [cat] = await db
      .select({ slug: categories.slug })
      .from(categories)
      .where(eq(categories.id, row.categoryId))
      .limit(1);
    categorySlug = cat?.slug;
  }

  const restricted = Boolean(row.restrictedGoodsFlag);
  const flaggedReason = Array.isArray(row.flaggedReasons) ? row.flaggedReasons[0] : null;

  // The seller's own price (what they receive) + the current margin, so the
  // form can show "buyers see ₹X" live as they type.
  const sellerPricePaise = effectiveSellerPrice(row.sellerPriceInr, row.basePriceInr);
  const sellerPriceRupees = sellerPricePaise ? Math.round(sellerPricePaise / 100) : 0;
  const markupBps = await currentMarkupBps();
  const dimUnit = isDimensionUnit(row.dimensionUnit) ? row.dimensionUnit : "cm";

  return (
    <div className="max-w-5xl">
      {!manual && <ListingStepper active="generate" />}
      <h1 className="font-serif text-h1 mb-2">{manual ? "Your listing" : "Looks good?"}</h1>
      <p className="text-body text-stone mb-6">
        {manual
          ? "Fill in every field, add photos and variants, then publish. Buyers see this exactly as you leave it."
          : "Edit anything, save when you're happy, then publish. Buyers see this exactly as you leave it."}
      </p>

      {restricted && (
        <div role="status" className="border-amber/40 bg-amber-l/30 rounded-card mb-8 border p-5">
          <p className="text-body text-ink font-medium">This category needs a human check.</p>
          <p className="text-body-sm text-stone mt-1 max-w-2xl">
            {flaggedReason
              ? `${flaggedReason} `
              : "Our AI flagged this listing as belonging to a category we hand-review. "}
            We'll email you when it's reviewed — usually within 24 hours. You can keep editing in
            the meantime, but publishing is paused until then.
          </p>
        </div>
      )}

      {/* Photos — full management (add, reorder, remove). */}
      <section className="border-mist bg-paper rounded-card mb-8 border p-6">
        <h2 className="font-serif text-h3 text-ink mb-1">Photos</h2>
        <p className="text-body-sm text-stone mb-5">
          Up to 10. The first photo is the hero buyers see everywhere — drag to reorder.
        </p>
        <PhotoUploader productId={row.id} initialPhotos={photos} />
      </section>

      <ListingReviewForm
        defaults={{
          productId: row.id,
          titleEn: isUntitled ? "" : row.titleEn,
          descriptionEn: row.descriptionEn ?? "",
          hsCode: row.hsCode ?? "",
          // Shown back exactly as the seller entered them (lib/listing/
          // measurements.ts); legacy rows read as whole grams + cm.
          weightValue: row.weightValue ?? row.weightG ?? 0,
          weightUnit: isWeightUnit(row.weightUnit) ? row.weightUnit : "g",
          dimensionUnit: dimUnit,
          length: row.lengthCm ? fromCm(row.lengthCm, dimUnit) : 0,
          width: row.widthCm ? fromCm(row.widthCm, dimUnit) : 0,
          height: row.heightCm ? fromCm(row.heightCm, dimUnit) : 0,
          // The seller edits THEIR price (what they receive), in rupees.
          // DB stores paise; converting here (and multiplying back on save)
          // keeps the units honest. The buyer list price is derived on save.
          basePriceInr: sellerPriceRupees,
          categorySlug,
          subcategorySlug: row.subcategorySlug,
          customCategory: row.customCategory,
          sellerNote: row.sellerNote,
          // A region on file = a claim exists (pending or verified).
          giClaimed: Boolean(row.giTagRegion),
          giRegion: row.giTagRegion,
          giVerified: row.giTagCertified,
          rfqEnabled: row.rfqEnabled,
          bulkOnly: row.bulkOnly,
          rfqMinQty: row.rfqMinQty,
          stockQty: row.stockQty,
          madeToOrder: row.madeToOrder,
          hasVariants: variantRows.length > 0,
          priceMinUsd: row.aiMetadata?.priceMinUsd,
          priceMaxUsd: row.aiMetadata?.priceMaxUsd,
          searchTags: row.aiMetadata?.searchTags,
        }}
        heroPhotoUrl={heroPhotoUrl}
        markupBps={markupBps}
        restricted={restricted}
        categories={categoryRows}
        shelvesByCategory={shelvesByCategory}
      />

      {/* Variants + inventory — sizes, colours, SKUs, per-variant stock. */}
      <VariantsEditor productId={row.id} initialRows={variantRows} />

      <p className="text-caption text-stone mt-10">
        {manual ? (
          <Link href="/seller/listings" className="underline-offset-4 hover:underline">
            ← Back to listings
          </Link>
        ) : (
          <Link
            href={`/seller/listings/new/quick/${productId}/category`}
            className="underline-offset-4 hover:underline"
          >
            ← Back to category
          </Link>
        )}
      </p>
    </div>
  );
}
