import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { ProposalReviewCard } from "@/components/admin/ProposalReviewCard";
import { requireAdmin } from "@/lib/auth/session";
import { subcategoriesFor } from "@/lib/categories/subcategories";
import { db } from "@/lib/db/client";
import { categories, categoryProposals, products, sellers, subcategories } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";

export const metadata = { title: "Categories · Admin" };
export const dynamic = "force-dynamic";

/**
 * /admin/categories — the verification gate for seller-proposed taxonomy.
 *
 * Sellers hit the limits of the curated shelf list constantly; they can now
 * propose one and keep publishing. Nothing they propose reaches a buyer
 * filter until it's approved here — that gate is the entire feature.
 *
 * Approving creates the live shelf AND backfills every product that was
 * waiting on the proposal, so the seller's existing listings appear under the
 * new filter immediately.
 */
export default async function AdminCategoriesPage() {
  await requireAdmin("/admin/categories");

  const pending = await db
    .select({
      id: categoryProposals.id,
      kind: categoryProposals.kind,
      proposedLabel: categoryProposals.proposedLabel,
      note: categoryProposals.note,
      createdAt: categoryProposals.createdAt,
      categoryName: categories.nameEn,
      categorySlug: categories.slug,
      sellerName: sellers.businessName,
      // How many listings are parked on this decision — the queue should
      // show what's actually waiting, not just a label.
      waitingProducts: sql<number>`(
        select count(*) from ${products}
        where ${products.categoryProposalId} = ${categoryProposals.id}
      )`.mapWith(Number),
    })
    .from(categoryProposals)
    .leftJoin(categories, eq(categories.id, categoryProposals.parentCategoryId))
    .leftJoin(sellers, eq(sellers.id, categoryProposals.sellerId))
    .where(eq(categoryProposals.status, "pending"))
    .orderBy(asc(categoryProposals.createdAt));

  const decided = await db
    .select({
      id: categoryProposals.id,
      proposedLabel: categoryProposals.proposedLabel,
      status: categoryProposals.status,
      reviewedAt: categoryProposals.reviewedAt,
      reviewNote: categoryProposals.reviewNote,
      categoryName: categories.nameEn,
    })
    .from(categoryProposals)
    .leftJoin(categories, eq(categories.id, categoryProposals.parentCategoryId))
    .where(sql`${categoryProposals.status} <> 'pending'`)
    .orderBy(desc(categoryProposals.reviewedAt))
    .limit(20);

  const liveShelves = await db
    .select({
      slug: subcategories.slug,
      label: subcategories.label,
      categoryName: categories.nameEn,
      categorySlug: categories.slug,
    })
    .from(subcategories)
    .innerJoin(categories, eq(categories.id, subcategories.categoryId))
    .where(and(isNull(subcategories.deletedAt), eq(categories.active, true)))
    .orderBy(asc(categories.position), asc(subcategories.label));

  return (
    <div className="mx-auto max-w-5xl px-6 py-10 md:px-8">
      <header className="mb-8">
        <p className="text-label text-stone mb-2 uppercase tracking-[2px]">Taxonomy</p>
        <h1 className="font-serif text-h1 text-ink mb-2">Category requests</h1>
        <p className="text-body text-stone max-w-prose">
          Shelves sellers asked for because nothing in the curated list fit. Their listings are
          already published — approving files them under the new shelf and puts it in buyer filters.
        </p>
      </header>

      <section className="mb-12">
        <h2 className="font-serif text-h3 text-ink mb-4">
          Pending{pending.length > 0 && ` (${pending.length})`}
        </h2>
        {pending.length === 0 ? (
          <p className="border-mist bg-paper rounded-card text-body-sm text-stone border p-6">
            Nothing waiting. Seller suggestions land here for review.
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {pending.map((p) => (
              <li key={p.id}>
                <ProposalReviewCard
                  proposal={{
                    id: p.id,
                    proposedLabel: p.proposedLabel,
                    note: p.note,
                    kind: p.kind,
                    categoryName: p.categoryName,
                    categorySlug: p.categorySlug,
                    sellerName: p.sellerName,
                    waitingProducts: p.waitingProducts,
                    createdAt: formatDate(p.createdAt),
                    existingShelves: p.categorySlug
                      ? subcategoriesFor(p.categorySlug).map((s) => s.label)
                      : [],
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-12">
        <h2 className="font-serif text-h3 text-ink mb-1">Live approved shelves</h2>
        <p className="text-body-sm text-stone mb-4">
          Added on top of the curated taxonomy. These appear in buyer filters now.
        </p>
        {liveShelves.length === 0 ? (
          <p className="border-mist bg-paper rounded-card text-body-sm text-stone border p-6">
            None yet — approved shelves show up here.
          </p>
        ) : (
          <ul className="border-mist bg-paper rounded-card divide-mist divide-y border">
            {liveShelves.map((s) => (
              <li
                key={`${s.categorySlug}-${s.slug}`}
                className="flex flex-wrap items-baseline justify-between gap-2 p-4"
              >
                <span className="text-body text-ink">{s.label}</span>
                <span className="text-caption text-stone">
                  {s.categoryName} · <code className="font-mono">{s.slug}</code>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {decided.length > 0 && (
        <section>
          <h2 className="font-serif text-h3 text-ink mb-4">Recently decided</h2>
          <ul className="border-mist bg-paper rounded-card divide-mist divide-y border">
            {decided.map((d) => (
              <li key={d.id} className="p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-body text-ink">{d.proposedLabel}</span>
                  <span
                    className={
                      d.status === "approved" ? "text-caption text-sage" : "text-caption text-stone"
                    }
                  >
                    {d.status}
                    {d.reviewedAt && ` · ${formatDate(d.reviewedAt)}`}
                  </span>
                </div>
                <p className="text-caption text-stone mt-0.5">
                  {d.categoryName ?? "New category"}
                  {d.reviewNote && ` — ${d.reviewNote}`}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
