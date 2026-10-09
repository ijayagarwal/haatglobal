import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { CategoryStepForm } from "@/components/seller/CategoryStepForm";
import { ListingStepper } from "@/components/seller/ListingStepper";
import { db } from "@/lib/db/client";
import { categories, products } from "@/lib/db/schema";
import { AI_LISTING_UNDER_MAINTENANCE } from "@/lib/seller/listing-maintenance";
import { requireOwnedProduct } from "@/lib/seller/owned-product";

type Params = Promise<{ productId: string }>;

export const metadata = { title: "Pick a category" };

/**
 * Step 3 of Quick flow — primary category. The AI suggestion runs lazily
 * from the client component (so this page renders instantly) and updates
 * the selected radio when it lands. Server-side we just hydrate the grid
 * + any previously-saved choice.
 */
export default async function CategoryStepPage({ params }: { params: Params }) {
  const { productId } = await params;
  await requireOwnedProduct(productId, `/seller/listings/new/quick/${productId}/category`);

  const [productRow, catRows] = await Promise.all([
    db
      .select({ categoryId: products.categoryId, customCategory: products.customCategory })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1),
    db
      .select({
        slug: categories.slug,
        nameEn: categories.nameEn,
        id: categories.id,
      })
      .from(categories)
      .where(eq(categories.active, true))
      .orderBy(asc(categories.position)),
  ]);

  const product = productRow[0];
  const options = catRows.map((c) => ({ slug: c.slug, nameEn: c.nameEn }));

  const defaultSlug = product?.categoryId
    ? (catRows.find((c) => c.id === product.categoryId)?.slug ?? null)
    : null;

  return (
    <div>
      <ListingStepper active="category" />
      <h1 className="font-serif text-h1 mb-2">Which corner of the haat?</h1>
      <p className="text-body text-stone mb-8">
        {AI_LISTING_UNDER_MAINTENANCE
          ? "Pick the shelf buyers will find this on."
          : "The AI will guess based on your photos and description — confirm or change."}
      </p>

      <CategoryStepForm
        productId={productId}
        options={options}
        defaultSlug={defaultSlug}
        defaultCustomCategory={product?.customCategory ?? null}
        initialSuggestion={null}
      />

      <p className="text-caption text-stone mt-6">
        <Link
          href={`/seller/listings/new/quick/${productId}/describe`}
          className="underline-offset-4 hover:underline"
        >
          ← Back to description
        </Link>
      </p>
    </div>
  );
}
