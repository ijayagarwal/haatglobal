import { asc, eq } from "drizzle-orm";
import { ListingStepper } from "@/components/seller/ListingStepper";
import { PhotoUploader } from "@/components/seller/PhotoUploader";
import { db } from "@/lib/db/client";
import { productMedia } from "@/lib/db/schema";
import { requireOwnedProduct } from "@/lib/seller/owned-product";
import { productPhotoPublicUrl } from "@/lib/storage/products";

type Params = Promise<{ productId: string }>;

export const metadata = { title: "Add photos" };

/**
 * Step 1 of Quick flow — upload product photos. Ownership of the draft is
 * enforced by the parent layout, so this page just loads the current
 * photo set and renders the uploader.
 *
 * Photos already persist to product_media inside the uploader's actions
 * — there is no separate "save" step here. Continue navigates forward,
 * Back goes to the method choice page.
 */
export default async function PhotosStepPage({ params }: { params: Params }) {
  const { productId } = await params;
  await requireOwnedProduct(productId, `/seller/listings/new/quick/${productId}/photos`);

  const rows = await db
    .select({
      id: productMedia.id,
      storagePath: productMedia.storagePath,
      url: productMedia.url,
      alt: productMedia.alt,
    })
    .from(productMedia)
    .where(eq(productMedia.productId, productId))
    .orderBy(asc(productMedia.position));

  const photos = rows.map((r) => ({
    id: r.id,
    path: r.storagePath,
    publicUrl: r.url ?? productPhotoPublicUrl(r.storagePath),
    alt: r.alt ?? undefined,
  }));

  const next = `/seller/listings/new/quick/${productId}/describe`;

  return (
    <div>
      <ListingStepper active="photos" />
      <h1 className="font-serif text-h1 mb-2">Show us what you made.</h1>
      <p className="text-body text-stone mb-8">
        Upload 1–10 photos. The first one is the hero buyers see first — drag to reorder anytime.
      </p>

      {/* The uploader owns the Continue gate so it enables the instant a
          photo lands — no refresh needed. */}
      <PhotoUploader
        productId={productId}
        initialPhotos={photos}
        continueHref={next}
        backHref="/seller/listings/new"
        backLabel="← Change method"
      />
    </div>
  );
}
