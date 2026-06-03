import { and, asc, desc, eq, ilike, inArray, type SQL, sql } from "drizzle-orm";
import Link from "next/link";
import { ExportReadinessScore } from "@/components/brand/ExportReadinessScore";
import { ListingRowActions } from "@/components/seller/listings/ListingRowActions";
import { ListingsFilters } from "@/components/seller/listings/ListingsFilters";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { categories, productMedia, products, sellers } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { buildListingsHref, PAGE_SIZE, parseListingsQuery } from "@/lib/seller/listings-query";
import { productPhotoPublicUrl } from "@/lib/storage/products";

export const metadata = { title: "Listings" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const STATUS_BADGE: Record<
  "draft" | "review" | "published" | "archived",
  { label: string; tone: "neutral" | "amber" | "sage" }
> = {
  draft: { label: "Draft", tone: "neutral" },
  review: { label: "Held for review", tone: "amber" },
  published: { label: "Published", tone: "sage" },
  archived: { label: "Archived", tone: "neutral" },
};

export default async function SellerListingsPage({ searchParams }: { searchParams: SearchParams }) {
  const profile = await requireSeller("/seller/listings");
  const raw = await searchParams;
  const query = parseListingsQuery(raw);

  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) {
    return <EmptyZero />;
  }

  const totalRow = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(products)
    .where(eq(products.sellerId, seller.id))
    .limit(1);
  const totalAllStatus = totalRow[0]?.n ?? 0;
  if (totalAllStatus === 0) {
    return <EmptyZero />;
  }

  const catRows = await db
    .select({
      id: categories.id,
      slug: categories.slug,
      nameEn: categories.nameEn,
    })
    .from(categories)
    .where(eq(categories.active, true))
    .orderBy(asc(categories.position));
  const categoryIdBySlug = new Map(catRows.map((c) => [c.slug, c.id]));

  // Build the WHERE
  const conditions: SQL[] = [eq(products.sellerId, seller.id)];
  if (query.status !== "all") {
    conditions.push(eq(products.status, query.status));
  }
  if (query.category) {
    const catId = categoryIdBySlug.get(query.category);
    if (catId) {
      conditions.push(eq(products.categoryId, catId));
    }
  }
  if (query.q.length > 0) {
    conditions.push(ilike(products.titleEn, `%${query.q}%`));
  }

  const orderBy =
    query.sort === "views"
      ? desc(products.viewCount)
      : query.sort === "orders"
        ? desc(products.orderCount)
        : desc(products.updatedAt);

  const offset = (query.page - 1) * PAGE_SIZE;

  const [{ filteredCount }] = (await db
    .select({ filteredCount: sql<number>`count(*)::int` })
    .from(products)
    .where(and(...conditions))
    .limit(1)) as Array<{ filteredCount: number }>;

  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      status: products.status,
      viewCount: products.viewCount,
      orderCount: products.orderCount,
      basePriceInr: products.basePriceInr,
      exportReadinessScore: products.exportReadinessScore,
      updatedAt: products.updatedAt,
      categoryName: categories.nameEn,
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(and(...conditions))
    .orderBy(orderBy)
    .limit(PAGE_SIZE)
    .offset(offset);

  // Hero photo lookup in one query (then mapped). Skip when no rows.
  const heroByProduct = new Map<string, string>();
  if (rows.length > 0) {
    const heroRows = await db
      .select({
        productId: productMedia.productId,
        storagePath: productMedia.storagePath,
        url: productMedia.url,
      })
      .from(productMedia)
      .where(
        and(
          inArray(
            productMedia.productId,
            rows.map((r) => r.id),
          ),
          eq(productMedia.isPrimary, true),
        ),
      );
    for (const h of heroRows) {
      heroByProduct.set(h.productId, h.url ?? productPhotoPublicUrl(h.storagePath));
    }
  }

  const totalPages = Math.max(1, Math.ceil(filteredCount / PAGE_SIZE));

  return (
    <div>
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="font-serif text-h1">Listings</h1>
        <Button asChild size="sm">
          <Link href="/seller/listings/new">Add product</Link>
        </Button>
      </div>

      <ListingsFilters
        status={query.status}
        category={query.category}
        q={query.q}
        sort={query.sort}
        categories={catRows}
      />

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="Nothing matches those filters."
            description="Loosen them, or clear them with one tap below."
            action={
              <Link href={buildListingsHref({})} className="text-ink underline underline-offset-4">
                Clear filters
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <Card>
            <div className="-mx-6 overflow-x-auto">
              <table className="w-full text-start">
                <thead>
                  <tr className="text-caption text-stone border-mist border-b">
                    <Th colSpan={2}>Product</Th>
                    <Th>Status</Th>
                    <Th>Views</Th>
                    <Th>Orders</Th>
                    <Th>Price</Th>
                    <Th>Last edited</Th>
                    <Th aria-label="actions" />
                  </tr>
                </thead>
                <tbody className="divide-mist divide-y">
                  {rows.map((r) => {
                    const hero = heroByProduct.get(r.id) ?? null;
                    const badge = STATUS_BADGE[r.status];
                    return (
                      <tr key={r.id} className="align-top">
                        <Td className="w-[72px] pe-0">
                          <div className="border-mist bg-bone-d aspect-square w-14 overflow-hidden rounded-input border">
                            {hero ? (
                              // biome-ignore lint/performance/noImgElement: Supabase Storage public URL, Next/Image needs remote pattern wiring (P6)
                              <img
                                src={hero}
                                alt=""
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <span className="text-stone/60 flex h-full w-full items-center justify-center text-caption">
                                ·
                              </span>
                            )}
                          </div>
                        </Td>
                        <Td>
                          <p className="text-body text-ink line-clamp-2 leading-tight">
                            {r.titleEn || "Untitled draft"}
                          </p>
                          {r.categoryName && (
                            <p className="text-caption text-stone mt-1">{r.categoryName}</p>
                          )}
                        </Td>
                        <Td>
                          <div className="flex flex-col items-start gap-1.5">
                            <Badge tone={badge.tone}>{badge.label}</Badge>
                            {typeof r.exportReadinessScore === "number" && (
                              <ExportReadinessScore score={r.exportReadinessScore} size="sm" />
                            )}
                          </div>
                        </Td>
                        <Td className="text-stone font-mono">{r.viewCount}</Td>
                        <Td className="text-stone font-mono">{r.orderCount}</Td>
                        <Td className="text-ink font-mono">
                          {r.basePriceInr
                            ? formatCurrency(r.basePriceInr, "INR", { hideDecimals: true })
                            : "—"}
                        </Td>
                        <Td className="text-stone whitespace-nowrap">{formatDate(r.updatedAt)}</Td>
                        <Td className="min-w-[180px]">
                          <ListingRowActions productId={r.id} status={r.status} slug={r.slug} />
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {totalPages > 1 && (
            <nav
              aria-label="Pagination"
              className="text-body-sm text-stone mt-6 flex items-center justify-between"
            >
              <span>
                Page {query.page} of {totalPages} · {filteredCount}{" "}
                {filteredCount === 1 ? "listing" : "listings"}
              </span>
              <div className="flex gap-2">
                <PageLink
                  query={query}
                  toPage={query.page - 1}
                  disabled={query.page <= 1}
                  label="← Previous"
                />
                <PageLink
                  query={query}
                  toPage={query.page + 1}
                  disabled={query.page >= totalPages}
                  label="Next →"
                />
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function PageLink({
  query,
  toPage,
  disabled,
  label,
}: {
  query: ReturnType<typeof parseListingsQuery>;
  toPage: number;
  disabled: boolean;
  label: string;
}) {
  if (disabled) {
    return (
      <span aria-disabled className="text-stone/50 text-body-sm px-3 py-1">
        {label}
      </span>
    );
  }
  return (
    <Link
      href={buildListingsHref({ ...query, page: toPage })}
      className="text-ink hover:bg-bone-d text-body-sm rounded-pill border border-transparent px-3 py-1 underline-offset-4 hover:underline"
    >
      {label}
    </Link>
  );
}

function Th({
  children,
  ...rest
}: { children?: React.ReactNode } & React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th scope="col" className="px-6 py-3 font-medium uppercase tracking-[0.3px]" {...rest}>
      {children}
    </th>
  );
}

function Td({
  children,
  className = "",
  ...rest
}: {
  children?: React.ReactNode;
  className?: string;
} & React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={`px-6 py-4 ${className}`} {...rest}>
      {children}
    </td>
  );
}

function EmptyZero() {
  return (
    <div>
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="font-serif text-h1">Listings</h1>
        <Button asChild size="sm">
          <Link href="/seller/listings/new">Add product</Link>
        </Button>
      </div>
      <Card>
        <EmptyState
          title="Your first listing is one upload away."
          description="Snap a few photos, write a sentence or two — our AI turns it into an export-ready listing in under a minute."
          action={
            <Button asChild>
              <Link href="/seller/listings/new">Add your first product</Link>
            </Button>
          }
        />
      </Card>
    </div>
  );
}
