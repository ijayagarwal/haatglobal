import { eq } from "drizzle-orm";
import Link from "next/link";
import { DescribeForm } from "@/components/seller/DescribeForm";
import { ListingStepper } from "@/components/seller/ListingStepper";
import { db } from "@/lib/db/client";
import { products } from "@/lib/db/schema";
import { requireOwnedProduct } from "@/lib/seller/owned-product";

type Params = Promise<{ productId: string }>;

export const metadata = { title: "Describe it" };

export default async function DescribeStepPage({ params }: { params: Params }) {
  const { productId } = await params;
  await requireOwnedProduct(productId, `/seller/listings/new/quick/${productId}/describe`);

  const [row] = await db
    .select({ descriptionEn: products.descriptionEn })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);

  return (
    <div>
      <ListingStepper active="describe" />
      <h1 className="font-serif text-h1 mb-2">Tell us about it, briefly.</h1>
      <p className="text-body text-stone mb-8">
        A sentence or two is plenty. Mention the craft, materials, and where it's from — the AI
        fills in the rest.
      </p>

      <DescribeForm productId={productId} defaultValue={row?.descriptionEn} />

      <p className="text-caption text-stone mt-6">
        <Link
          href={`/seller/listings/new/quick/${productId}/photos`}
          className="underline-offset-4 hover:underline"
        >
          ← Back to photos
        </Link>
      </p>
    </div>
  );
}
