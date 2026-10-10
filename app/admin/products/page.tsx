import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import Image from "next/image";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Pagination } from "@/components/buyer/category/Pagination";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { takeDownProduct } from "@/lib/admin/product-actions";
import { requireAdmin } from "@/lib/auth/session";
import { totalPagesFor } from "@/lib/buyer/pagination";
import { db } from "@/lib/db/client";
import { categories, productMedia, products, sellers, users } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { productPhotoPublicUrl } from "@/lib/storage/products";

export const metadata = { title: "Products — Admin", robots: { index: false, follow: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const PAGE_SIZE = 40;
const STATUSES = ["all", "published", "review", "draft", "archived"] as const;
/** Data-quality filters — each is a reason a listing can't be bought or shipped well. */
const ISSUES = {
  no_price: { label: "No price", where: () => isNull(products.basePriceInr) },
  no_weight: {
    label: "No weight",
    where: () => or(isNull(products.weightG), lte(products.weightG, 0)),
  },
  no_hs: { label: "No HS code", where: () => isNull(products.hsCode) },
  out_of_stock: {
    label: "Out of stock",
    where: () =>
      and(
        eq(products.madeToOrder, false),
        lte(products.stockQty, 0),
        sql`NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = ${products.id} AND v.stock > 0 AND v.available)`,
      ),
  },
  no_photo: {
    label: "No photo",
    where: () =>
      sql`NOT EXISTS (SELECT 1 FROM product_media m WHERE m.product_id = ${products.id})`,
  },
} as const;
type Issue = keyof typeof ISSUES;

const inr = (paise: number | null) =>
  paise === null ? "—" : formatCurrency(paise, "INR", { fromMinor: true });

/**
 * /admin/products — the whole catalogue, searchable and filterable, with the
 * data problems that stop a listing selling well surfaced as one-click
 * filters. Admins could previously only see listings the scanners flagged.
 */
export default async function AdminProductsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin("/admin/products");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const status = STATUSES.includes(sp.status as (typeof STATUSES)[number])
    ? (sp.status as (typeof STATUSES)[number])
    : "all";
  const issue = typeof sp.issue === "string" && sp.issue in ISSUES ? (sp.issue as Issue) : null;
  const category = typeof sp.category === "string" ? sp.category : "";
  const page = Math.max(1, Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1);

  const conditions: SQL[] = [];
  if (status !== "all") conditions.push(eq(products.status, status));
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    conditions.push(
      or(
        ilike(products.titleEn, like),
        ilike(products.slug, like),
        ilike(sellers.businessName, like),
      ) as SQL,
    );
  }
  if (issue) conditions.push(ISSUES[issue].where() as SQL);
  if (category) conditions.push(eq(categories.slug, category));
  const where = conditions.length ? and(...conditions) : undefined;

  const [rows, [{ total }], cats, statusCounts] = await Promise.all([
    db
      .select({
        id: products.id,
        slug: products.slug,
        title: products.titleEn,
        status: products.status,
        basePriceInr: products.basePriceInr,
        sellerPriceInr: products.sellerPriceInr,
        stockQty: products.stockQty,
        madeToOrder: products.madeToOrder,
        orderCount: products.orderCount,
        viewCount: products.viewCount,
        updatedAt: products.updatedAt,
        sellerId: sellers.id,
        sellerName: sellers.businessName,
        ownerName: users.name,
        categoryName: categories.nameEn,
        customCategory: products.customCategory,
        flaggedReasons: products.flaggedReasons,
      })
      .from(products)
      .innerJoin(sellers, eq(sellers.id, products.sellerId))
      .leftJoin(users, eq(users.id, sellers.userId))
      .leftJoin(categories, eq(categories.id, products.categoryId))
      .where(where)
      .orderBy(desc(products.updatedAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db
      .select({ total: count() })
      .from(products)
      .innerJoin(sellers, eq(sellers.id, products.sellerId))
      .leftJoin(categories, eq(categories.id, products.categoryId))
      .where(where),
    db
      .select({ slug: categories.slug, name: categories.nameEn })
      .from(categories)
      .orderBy(asc(categories.position)),
    db.select({ status: products.status, n: count() }).from(products).groupBy(products.status),
  ]);
  const countFor = (s: string) =>
    s === "all"
      ? statusCounts.reduce((t, r) => t + r.n, 0)
      : (statusCounts.find((r) => r.status === s)?.n ?? 0);

  const ids = rows.map((r) => r.id);
  const media =
    ids.length === 0
      ? []
      : await db
          .select({
            productId: productMedia.productId,
            url: productMedia.url,
            path: productMedia.storagePath,
            isPrimary: productMedia.isPrimary,
          })
          .from(productMedia)
          .where(and(inArray(productMedia.productId, ids), eq(productMedia.isPrimary, true)));
  const photo = new Map(media.map((m) => [m.productId, m.url ?? productPhotoPublicUrl(m.path)]));

  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const merged = {
      q,
      status: status === "all" ? "" : status,
      issue: issue ?? "",
      category,
      ...patch,
    };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/admin/products?${s}` : "/admin/products";
  };

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-label text-stone uppercase tracking-[2px]">Catalogue</p>
        <h1 className="font-serif text-h1 mt-1">Products</h1>
        <p className="text-body-sm text-stone mt-2">
          {total} matching · seller price is what the seller receives; list price is what buyers
          see.
        </p>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="Status">
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={href({ status: s === "all" ? null : s, page: null })}
            className={`text-body-sm rounded-full border px-3 py-1.5 capitalize ${
              status === s
                ? "bg-ink text-paper border-ink"
                : "border-mist bg-paper hover:border-ink"
            }`}
          >
            {s} <span className="tabular-nums opacity-70">{countFor(s)}</span>
          </Link>
        ))}
      </nav>

      <form method="get" className="flex flex-wrap items-center gap-2">
        {status !== "all" && <input type="hidden" name="status" value={status} />}
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Title, slug or seller…"
          className="border-mist bg-paper text-body-sm h-9 w-full max-w-sm rounded-card border px-3"
        />
        <select
          name="category"
          defaultValue={category}
          className="border-mist bg-paper text-body-sm h-9 rounded-card border px-2"
        >
          <option value="">All categories</option>
          {cats.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          name="issue"
          defaultValue={issue ?? ""}
          className="border-mist bg-paper text-body-sm h-9 rounded-card border px-2"
        >
          <option value="">Any data quality</option>
          {Object.entries(ISSUES).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <button type="submit" className="bg-ink text-paper h-9 rounded-card px-4 text-body-sm">
          Filter
        </button>
        {(q || issue || category || status !== "all") && (
          <Link
            href="/admin/products"
            className="text-body-sm text-stone underline underline-offset-4"
          >
            Clear
          </Link>
        )}
      </form>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No listings match."
            description="Loosen a filter or clear the search."
          />
        </Card>
      ) : (
        <Card inset="none">
          <div className="overflow-x-auto">
            <table className="text-body-sm w-full min-w-[860px]">
              <thead className="text-label text-stone border-mist border-b uppercase tracking-[1px]">
                <tr>
                  <th className="p-3 text-start font-normal">Listing</th>
                  <th className="p-3 text-start font-normal">Seller</th>
                  <th className="p-3 text-start font-normal">Status</th>
                  <th className="p-3 text-end font-normal">Seller / list</th>
                  <th className="p-3 text-end font-normal">Stock</th>
                  <th className="p-3 text-end font-normal">Views · orders</th>
                  <th className="p-3 text-start font-normal">Updated</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody className="divide-mist divide-y">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="p-3">
                      <div className="flex items-start gap-3">
                        <div className="bg-paper border-mist relative h-12 w-12 shrink-0 overflow-hidden rounded-xs border">
                          {photo.get(r.id) && (
                            <Image
                              src={photo.get(r.id) as string}
                              alt=""
                              fill
                              sizes="48px"
                              className="object-contain"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          {r.slug && r.status === "published" ? (
                            <Link
                              href={`/products/${r.slug}`}
                              target="_blank"
                              className="text-ink line-clamp-2 hover:underline"
                            >
                              {r.title}
                            </Link>
                          ) : (
                            <span className="text-ink line-clamp-2">{r.title}</span>
                          )}
                          <span className="text-caption text-stone">
                            {r.categoryName ?? r.customCategory ?? "Uncategorised"}
                          </span>
                          {r.status === "review" && r.flaggedReasons?.[0] && (
                            <span className="text-caption text-amber block">
                              {r.flaggedReasons[0]}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="p-3">
                      <Link href={`/admin/sellers/${r.sellerId}`} className="hover:underline">
                        {r.sellerName ?? r.ownerName ?? "—"}
                      </Link>
                    </td>
                    <td className="p-3 capitalize">{r.status}</td>
                    <td className="p-3 text-end font-mono tabular-nums">
                      {inr(r.sellerPriceInr ?? r.basePriceInr)}
                      <span className="text-caption text-stone block">{inr(r.basePriceInr)}</span>
                    </td>
                    <td className="p-3 text-end font-mono">
                      {r.madeToOrder ? "MTO" : (r.stockQty ?? "—")}
                    </td>
                    <td className="p-3 text-end font-mono">
                      {r.viewCount} · {r.orderCount}
                    </td>
                    <td className="text-stone p-3 whitespace-nowrap">{formatDate(r.updatedAt)}</td>
                    <td className="p-3">
                      {r.status === "published" && (
                        <details className="relative">
                          <summary className="text-caption text-stone hover:text-ink cursor-pointer list-none">
                            Take down ▾
                          </summary>
                          <div className="border-mist bg-paper absolute end-0 z-10 mt-2 w-72 rounded-card border p-3 shadow-lg">
                            <ActionForm
                              action={takeDownProduct}
                              confirm="Take this listing off the storefront?"
                            >
                              <input type="hidden" name="productId" value={r.id} />
                              <textarea
                                name="reason"
                                required
                                minLength={8}
                                rows={3}
                                placeholder="Reason (the seller sees this)"
                                className="border-mist text-body-sm mb-2 w-full rounded-card border px-2 py-1.5"
                              />
                              <SubmitButton pendingLabel="Taking down…">Take down</SubmitButton>
                            </ActionForm>
                          </div>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Pagination
        currentPage={page}
        totalPages={totalPagesFor(total, PAGE_SIZE)}
        totalItems={total}
        hrefForPage={(p) => href({ page: p > 1 ? String(p) : null })}
      />
    </div>
  );
}
