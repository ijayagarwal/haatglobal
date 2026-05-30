import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { ListingGenerationRunner } from "@/components/seller/ListingGenerationRunner";
import { ListingStepper } from "@/components/seller/ListingStepper";
import { db } from "@/lib/db/client";
import { products } from "@/lib/db/schema";

type Params = Promise<{ productId: string }>;

export const metadata = { title: "Generating your listing" };

/**
 * Step 4 of Quick flow — call Claude with photos + description + category
 * and persist the result. The page is a thin server shell: it gates on
 * the three previous steps having something saved (description + category)
 * and renders the client runner. If the seller landed here too early, we
 * bounce them back to the relevant step.
 */
export default async function GenerateStepPage({ params }: { params: Params }) {
  const { productId } = await params;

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
