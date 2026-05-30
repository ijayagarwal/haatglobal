import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ListingReviewForm } from "@/components/seller/ListingReviewForm";
import { ListingStepper } from "@/components/seller/ListingStepper";
import { db } from "@/lib/db/client";
import { productMedia, products } from "@/lib/db/schema";
import { productPhotoPublicUrl } from "@/lib/storage/products";

type Params = Promise<{ productId: string }>;

export const metadata = { title: "Review your listing" };

/**
 * Step 5 of Quick flow — the review page. Edit anything, save, or publish.
 * If the AI flagged the product as restricted, the page leads with a sage-
 * adjacent amber banner and disables the Publish CTA. The same gate is
 * enforced server-side inside publishListing — disabling the button is
 * only a UX nicety.
 */
export default async function ReviewStepPage({ params }: { params: Params }) {
  const { productId } = await params;

  const [row] = await db
    .select({
      id: products.id,
      titleEn: products.titleEn,
      descriptionEn: products.descriptionEn,
      hsCode: products.hsCode,
      weightG: products.weightG,
      lengthCm: products.lengthCm,
      widthCm: products.widthCm,
      heightCm: products.heightCm,
      basePriceInr: products.basePriceInr,
      restrictedGoodsFlag: products.restrictedGoodsFlag,
      flaggedReasons: products.flaggedReasons,
      aiMetadata: products.aiMetadata,
      status: products.status,
    })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);

  if (!row || !row.titleEn || row.titleEn === "Untitled draft") {
    redirect(`/seller/listings/new/quick/${productId}/generate`);
  }

  const photos = await db
    .select({ storagePath: productMedia.storagePath, url: productMedia.url })
    .from(productMedia)
    .where(eq(productMedia.productId, productId))
    .orderBy(asc(productMedia.position))
    .limit(1);
  const heroPhotoUrl =
    photos[0]?.url ?? (photos[0] ? productPhotoPublicUrl(photos[0].storagePath) : null);

  const restricted = Boolean(row.restrictedGoodsFlag);
  const flaggedReason = Array.isArray(row.flaggedReasons) ? row.flaggedReasons[0] : null;

  return (
    <div className="max-w-5xl">
      <ListingStepper active="generate" />
      <h1 className="font-serif text-h1 mb-2">Looks good?</h1>
      <p className="text-body text-stone mb-6">
        Edit anything, save when you're happy, then publish. Buyers see this exactly as you leave
        it.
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

      <ListingReviewForm
        defaults={{
          productId: row.id,
          titleEn: row.titleEn,
          descriptionEn: row.descriptionEn ?? "",
          hsCode: row.hsCode ?? "",
          weightG: row.weightG ?? 0,
          lengthCm: row.lengthCm ?? 0,
          widthCm: row.widthCm ?? 0,
          heightCm: row.heightCm ?? 0,
          basePriceInr: row.basePriceInr ?? 0,
          priceMinUsd: row.aiMetadata?.priceMinUsd,
          priceMaxUsd: row.aiMetadata?.priceMaxUsd,
          searchTags: row.aiMetadata?.searchTags,
        }}
        heroPhotoUrl={heroPhotoUrl}
        restricted={restricted}
      />

      <p className="text-caption text-stone mt-10">
        <Link
          href={`/seller/listings/new/quick/${productId}/category`}
          className="underline-offset-4 hover:underline"
        >
          ← Back to category
        </Link>
      </p>
    </div>
  );
}
