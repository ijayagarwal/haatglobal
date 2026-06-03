import { and, count, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { requireFieldRep } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orderItems, products, sellers, users } from "@/lib/db/schema";
import {
  classifyStage,
  nextStep,
  type PipelineSeller,
  type PipelineStage,
  stageHistogram,
  stageLabel,
  stageTone,
} from "@/lib/field-rep/pipeline";

export const metadata = { title: "Field rep · pipeline" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Field-rep pipeline view — Plan P6.C011.
 *
 * Bucketed by funnel stage (signup / first listing / first order /
 * activated) so the rep can see at a glance where their sellers
 * are stuck. Stage chips filter the list; the search box scans
 * seller name + email.
 *
 * Scope is enforced server-side: where(onboarded_by_user_id =
 * rep.id). A rep never sees another rep's pipeline.
 */
export default async function FieldRepHomePage({ searchParams }: { searchParams: SearchParams }) {
  const rep = await requireFieldRep();
  const raw = await searchParams;

  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const stageParam = typeof raw.stage === "string" ? raw.stage : "";
  const stageFilter: PipelineStage | "all" = isStage(stageParam) ? stageParam : "all";

  const baseConditions = [eq(sellers.onboardedByUserId, rep.id), isNull(sellers.deletedAt)];
  if (q.length > 0) {
    baseConditions.push(
      or(
        ilike(users.email, `%${q}%`),
        ilike(users.name, `%${q}%`),
        ilike(sellers.businessName, `%${q}%`),
      )!,
    );
  }

  const rows = await db
    .select({
      seller: sellers,
      sellerEmail: users.email,
      sellerName: users.name,
    })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(...baseConditions))
    .orderBy(desc(sellers.createdAt))
    .limit(200);

  // Per-seller counters: one round-trip each across the slice.
  const sellerIds = rows.map((r) => r.seller.id);
  const productCounts = new Map<string, number>();
  const orderCounts = new Map<string, number>();
  if (sellerIds.length > 0) {
    const productRows = await db
      .select({ sellerId: products.sellerId, n: count() })
      .from(products)
      .where(and(inArray(products.sellerId, sellerIds), eq(products.status, "published")))
      .groupBy(products.sellerId);
    for (const r of productRows) productCounts.set(r.sellerId, Number(r.n));

    const orderRows = await db
      .select({
        sellerId: orderItems.sellerId,
        n: sql<number>`COUNT(DISTINCT ${orderItems.orderId})`,
      })
      .from(orderItems)
      .where(inArray(orderItems.sellerId, sellerIds))
      .groupBy(orderItems.sellerId);
    for (const r of orderRows) {
      if (r.sellerId) orderCounts.set(r.sellerId, Number(r.n));
    }
  }

  const augmented: Array<{
    seller: PipelineSeller;
    sellerEmail: string | null;
    sellerName: string | null;
  }> = rows.map((r) => ({
    seller: {
      ...r.seller,
      publishedProductCount: productCounts.get(r.seller.id) ?? 0,
      orderCount: orderCounts.get(r.seller.id) ?? 0,
    },
    sellerEmail: r.sellerEmail,
    sellerName: r.sellerName,
  }));

  const histogram = stageHistogram(augmented.map((a) => a.seller));
  const filtered =
    stageFilter === "all"
      ? augmented
      : augmented.filter((a) => classifyStage(a.seller) === stageFilter);

  return (
    <div>
      <div className="mb-8 flex items-end justify-between gap-6">
        <div>
          <p className="text-label text-stone mb-2 uppercase tracking-[2px]">Your pipeline</p>
          <h1 className="font-serif text-h1">Onboardings</h1>
        </div>
        <Button asChild size="md">
          <Link href="/field-rep/onboard/new">Start a new onboarding</Link>
        </Button>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {histogram.map((h) => (
          <Link
            key={h.stage}
            href={`/field-rep?stage=${h.stage}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={`border-mist bg-paper hover:border-ink rounded-card border p-4 transition-colors ${
              stageFilter === h.stage ? "border-ink" : ""
            }`}
          >
            <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">
              {stageLabel(h.stage)}
            </p>
            <p className="font-serif text-h2 tabular-nums">{h.count}</p>
          </Link>
        ))}
      </div>

      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        {stageFilter !== "all" && <input type="hidden" name="stage" value={stageFilter} />}
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Name, email, or business…"
          aria-label="Search sellers"
          className="border-mist bg-paper focus:border-ink text-body-sm w-full max-w-md rounded-card border px-3 py-2 outline-none"
        />
        <button
          type="submit"
          className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border px-4 py-2 transition-colors"
        >
          Search
        </button>
        {(q !== "" || stageFilter !== "all") && (
          <Link
            href="/field-rep"
            className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
          >
            Clear
          </Link>
        )}
      </form>

      {filtered.length === 0 ? (
        <EmptyState filtered={q !== "" || stageFilter !== "all"} />
      ) : (
        <ul className="border-mist divide-mist bg-paper divide-y rounded-card border">
          {filtered.map(({ seller, sellerEmail, sellerName }) => {
            const stage = classifyStage(seller);
            const next = nextStep(seller);
            return (
              <li
                key={seller.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div className="min-w-0">
                  <p className="text-body text-ink truncate">
                    {sellerName ?? seller.businessName ?? "(no name yet)"}
                  </p>
                  <p className="text-caption text-stone truncate">
                    {sellerEmail ?? "—"} · next: {next.label}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge tone={stageTone(stage)}>{stageLabel(stage)}</Badge>
                  <Link
                    href={`/field-rep/onboard/${seller.id}`}
                    className="text-body-sm text-ink underline-offset-4 hover:underline"
                  >
                    Open
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function EmptyState({ filtered }: { filtered: boolean }) {
  if (filtered) {
    return (
      <div className="border-mist bg-paper rounded-card border p-10 text-center">
        <h2 className="font-serif text-h3 mb-2">Nothing matches that filter.</h2>
        <p className="text-body text-stone mb-6">Try a different stage chip or clear the search.</p>
        <Button asChild size="md" variant="secondary">
          <Link href="/field-rep">Clear filters</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="border-mist bg-paper rounded-card border p-10 text-center">
      <h2 className="font-serif text-h3 mb-2">Nothing to pick up yet.</h2>
      <p className="text-body text-stone mb-6">
        Start a new seller's journey — phone, name, email is enough. They confirm Aadhaar themselves
        on their own device.
      </p>
      <Button asChild size="md">
        <Link href="/field-rep/onboard/new">Start a new onboarding</Link>
      </Button>
    </div>
  );
}

function isStage(s: string): s is PipelineStage {
  return s === "signup" || s === "first_listing" || s === "first_order" || s === "activated";
}
