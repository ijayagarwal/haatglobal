import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { BulkListingUploader } from "@/components/seller/BulkListingUploader";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { categories } from "@/lib/db/schema";

export const metadata = { title: "Bulk upload listings" };

/**
 * /seller/listings/bulk — CSV bulk-listing importer.
 *
 * Loads the active category slugs server-side so the uploader can both
 * validate slugs in the browser preview and show them as a reference. Each
 * valid row becomes a draft via the bulkCreateListings action.
 */
export default async function BulkListingPage() {
  await requireSeller("/seller/listings/bulk");

  const cats = await db
    .select({ slug: categories.slug, nameEn: categories.nameEn })
    .from(categories)
    .where(eq(categories.active, true))
    .orderBy(asc(categories.position));

  return (
    <div className="max-w-3xl">
      <p className="text-label text-stone mb-2 uppercase tracking-[2px]">Bulk upload</p>
      <h1 className="font-serif text-h1 mb-3">List many products at once</h1>
      <p className="text-body text-stone mb-8 max-w-prose">
        Bringing a whole catalogue across? Upload a CSV to create draft listings in one go. Each row
        becomes a draft — add photos and publish each from your listings, where every piece still
        passes our usual checks before it goes live.
      </p>

      <BulkListingUploader categories={cats} />

      <p className="text-caption text-stone mt-8">
        <Link href="/seller/listings/new" className="underline-offset-4 hover:underline">
          ← Other ways to add a product
        </Link>
      </p>
    </div>
  );
}
