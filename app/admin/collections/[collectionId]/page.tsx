import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import {
  publishCollectionNow,
  scheduleCollection,
  setFeaturedCollection,
  unpublishCollection,
} from "@/lib/admin/collection-actions";
import { collectionStatus } from "@/lib/admin/collection-status";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { collectionProducts, collections, products } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { CollectionDetailForm } from "./CollectionDetailForm";
import { CollectionProductsForm } from "./CollectionProductsForm";

export const metadata = {
  title: "Edit collection — Admin",
  robots: { index: false, follow: false },
};

type Params = Promise<{ collectionId: string }>;

/**
 * /admin/collections/[id] — Plan P6.C016-018.
 *
 * Edit pane (left): name, slug, kicker, intro, hero, position.
 * Side rail (right): publish / schedule / feature controls.
 * Bottom: product slots with add + remove.
 */
export default async function AdminCollectionDetailPage({ params }: { params: Params }) {
  await requireAdmin("/admin/collections");
  const { collectionId } = await params;

  const [collection] = await db
    .select()
    .from(collections)
    .where(eq(collections.id, collectionId))
    .limit(1);
  if (!collection) notFound();

  const productsInCollection = await db
    .select({
      productId: collectionProducts.productId,
      position: collectionProducts.position,
      titleEn: products.titleEn,
      slug: products.slug,
      status: products.status,
    })
    .from(collectionProducts)
    .innerJoin(products, eq(products.id, collectionProducts.productId))
    .where(eq(collectionProducts.collectionId, collectionId))
    .orderBy(asc(collectionProducts.position));

  const status = collectionStatus(collection.publishedAt);
  const scheduledDefault = collection.publishedAt
    ? new Date(collection.publishedAt).toISOString().slice(0, 16)
    : "";

  return (
    <div>
      <Link
        href="/admin/collections"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Collections
      </Link>

      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <p className="text-label text-stone uppercase tracking-[2px]">Collection</p>
          <h1 className="font-serif text-h1 mt-1">{collection.nameEn}</h1>
          <p className="text-body-sm text-stone mt-1">
            <span className="font-mono">/collections/{collection.slug}</span> · status {status}
            {collection.isFeatured && " · featured on homepage"}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="md:col-span-2">
          <Card>
            <CollectionDetailForm
              defaults={{
                collectionId: collection.id,
                nameEn: collection.nameEn,
                slug: collection.slug,
                kicker: collection.kicker,
                introEn: collection.introEn,
                heroImageUrl: collection.heroImageUrl,
                heroOverlayTint: collection.heroOverlayTint,
                position: collection.position,
              }}
            />
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <h2 className="font-serif text-h3 mb-3">Publish</h2>
            <p className="text-body-sm text-stone mb-4">
              {status === "draft" && "Not yet visible to buyers."}
              {status === "scheduled" &&
                collection.publishedAt &&
                `Goes live ${formatDate(collection.publishedAt)}.`}
              {status === "published" &&
                collection.publishedAt &&
                `Live since ${formatDate(collection.publishedAt)}.`}
            </p>
            <div className="flex flex-col gap-2">
              <form action={publishCollectionNow}>
                <input type="hidden" name="collectionId" value={collection.id} />
                <button
                  type="submit"
                  disabled={status === "published"}
                  className="border-sage text-sage text-body-sm hover:bg-sage hover:text-paper disabled:opacity-50 w-full rounded-card border bg-paper px-4 py-2 transition-colors"
                >
                  Publish now
                </button>
              </form>
              <details className="border-mist rounded-card border p-3">
                <summary className="text-body-sm text-ink cursor-pointer">Schedule</summary>
                <form action={scheduleCollection} className="mt-2 flex flex-col gap-2">
                  <input type="hidden" name="collectionId" value={collection.id} />
                  <input
                    type="datetime-local"
                    name="publishAt"
                    required
                    defaultValue={scheduledDefault}
                    className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
                  />
                  <button
                    type="submit"
                    className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border bg-paper px-3 py-1.5 transition-colors"
                  >
                    Set schedule
                  </button>
                </form>
              </details>
              {collection.publishedAt && (
                <form action={unpublishCollection}>
                  <input type="hidden" name="collectionId" value={collection.id} />
                  <button
                    type="submit"
                    className="text-body-sm text-stone hover:text-ink w-full px-4 py-2 text-start underline-offset-4 hover:underline"
                  >
                    Unpublish (also clears featured)
                  </button>
                </form>
              )}
            </div>
          </Card>

          <Card>
            <h2 className="font-serif text-h3 mb-3">Homepage hero</h2>
            <p className="text-body-sm text-stone mb-4">
              At most one featured collection at a time. Toggling on demotes the previous one.
            </p>
            <form action={setFeaturedCollection}>
              <input type="hidden" name="collectionId" value={collection.id} />
              <input type="hidden" name="isFeatured" value={collection.isFeatured ? "" : "true"} />
              <button
                type="submit"
                disabled={status !== "published"}
                className={`w-full rounded-card border px-4 py-2 text-body-sm transition-colors disabled:opacity-50 ${
                  collection.isFeatured
                    ? "border-madder text-madder hover:bg-madder hover:text-paper bg-paper"
                    : "border-ink text-ink hover:bg-ink hover:text-paper bg-paper"
                }`}
              >
                {collection.isFeatured ? "Remove from hero" : "Promote to hero"}
              </button>
            </form>
            {status !== "published" && (
              <p className="text-caption text-stone mt-2">Publish first.</p>
            )}
          </Card>
        </div>
      </div>

      <Card className="mt-6">
        <h2 className="font-serif text-h3 mb-4">Pieces ({productsInCollection.length})</h2>
        <CollectionProductsForm
          collectionId={collection.id}
          current={productsInCollection.map((p) => ({
            productId: p.productId,
            titleEn: p.titleEn,
            slug: p.slug ?? "",
            status: p.status,
            position: p.position,
          }))}
        />
      </Card>
    </div>
  );
}
