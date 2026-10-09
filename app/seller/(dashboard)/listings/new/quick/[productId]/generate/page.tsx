import { Wrench } from "@phosphor-icons/react/dist/ssr";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ListingGenerationRunner } from "@/components/seller/ListingGenerationRunner";
import { ListingStepper } from "@/components/seller/ListingStepper";
import { db } from "@/lib/db/client";
import { products } from "@/lib/db/schema";
import { AI_LISTING_UNDER_MAINTENANCE } from "@/lib/seller/listing-maintenance";
import { requireOwnedProduct } from "@/lib/seller/owned-product";

type Params = Promise<{ productId: string }>;

export const metadata = { title: "Generating your listing" };

/**
 * Step 4 of Quick flow — call Claude with photos + description + category
 * and persist the result. The page is a thin server shell: it gates on
 * the three previous steps having something saved (description + category)
 * and renders the client runner. If the seller landed here too early, we
 * bounce them back to the relevant step.
 *
 * While the AI is under maintenance the page skips the runner (and the
 * step gates — the manual editor needs neither) and hands the seller to
 * the manual editor with everything they've saved so far intact.
 */
export default async function GenerateStepPage({ params }: { params: Params }) {
  const { productId } = await params;
  await requireOwnedProduct(productId, `/seller/listings/new/quick/${productId}/generate`);

  if (AI_LISTING_UNDER_MAINTENANCE) {
    return (
      <div>
        <ListingStepper active="generate" />
        <h1 className="font-serif text-h1 mb-2">The AI writer is under maintenance.</h1>
        <p className="text-body text-stone mb-8 max-w-prose">
          We're upgrading it to a new engine and it'll be back soon. Everything you've added so far
          — photos, notes, category — is saved on this draft. Finish it yourself in the manual
          editor.
        </p>
        <div className="border-mist bg-bone-d/60 rounded-card flex flex-col items-center gap-4 border border-dashed p-10 text-center">
          <Wrench size={32} weight="light" className="text-stone" />
          <Link
            href={`/seller/listings/new/quick/${productId}/review?flow=manual`}
            className="bg-ink text-paper hover:bg-ink/90 rounded-button inline-flex h-11 items-center justify-center px-6 text-body-sm font-medium transition-colors"
          >
            Finish in the manual editor
          </Link>
        </div>
      </div>
    );
  }

  const [row] = await db
    .select({
      description: products.descriptionEn,
      categoryId: products.categoryId,
    })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);

  if (!row?.description || row.description.trim().length < 12) {
    redirect(`/seller/listings/new/quick/${productId}/describe`);
  }
  if (!row.categoryId) {
    redirect(`/seller/listings/new/quick/${productId}/category`);
  }

  return (
    <div>
      <ListingStepper active="generate" />
      <h1 className="font-serif text-h1 mb-2">Writing your listing…</h1>
      <p className="text-body text-stone mb-8">
        Claude is studying your photos and notes. This usually takes 30 to 60 seconds.
      </p>

      <ListingGenerationRunner
        productId={productId}
        reviewHref={`/seller/listings/new/quick/${productId}/review`}
      />
    </div>
  );
}
