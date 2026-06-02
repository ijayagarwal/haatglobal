import { and, count, eq, gte } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orders, productMedia, products, sellers } from "@/lib/db/schema";
import {
  checkSampleCap,
  SAMPLE_CAP_PER_30_DAYS,
  SAMPLE_CAP_WINDOW_DAYS,
} from "@/lib/samples/policy";
import { SampleRequestForm } from "./SampleRequestForm";

export const metadata = {
  title: "Request a sample",
  robots: { index: false, follow: false },
};

/**
 * /products/[slug]/sample — Plan P5.C046.
 *
 * Trade-tier samples only. The buyer arrives from the quote
 * comparison Sheet (after seeing the seller's catalogue) or from
 * the product page directly. Gates:
 *   • Must be a B2B buyer (redirects to /business/register)
 *   • Product must be published
 *   • Seller must be trade-tier (otherwise 404 — the link
 *     shouldn't have been visible to start)
 *
 * Shows the buyer's remaining sample cap up front so they don't
 * fill the form just to get a "limit reached" message at submit.
 */
export default async function ProductSamplePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const profile = await requireB2BBuyer(`/products/${slug}/sample`);

  const [product] = await db
    .select({
      id: products.id,
      titleEn: products.titleEn,
      slug: products.slug,
      sellerId: products.sellerId,
      sellerBusinessName: sellers.businessName,
      sellerCity: sellers.city,
      sellerState: sellers.state,
      sellerTier: sellers.tier,
      status: products.status,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(eq(products.slug, slug))
    .limit(1);
  if (!product || product.status !== "published") notFound();
  if (product.sellerTier !== "trade") redirect(`/products/${slug}`);

  const [hero] = await db
    .select({ url: productMedia.url, type: productMedia.type })
    .from(productMedia)
    .where(eq(productMedia.productId, product.id))
    .limit(1);

  // Current cap usage.
  const windowStart = new Date(Date.now() - SAMPLE_CAP_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const [capRow] = await db
    .select({ n: count() })
    .from(orders)
    .where(
      and(
        eq(orders.userId, profile.id),
        eq(orders.isSample, true),
        gte(orders.placedAt, windowStart),
      ),
    );
  const used = Number(capRow?.n ?? 0);
  const cap = checkSampleCap(used);

  const location = [product.sellerCity, product.sellerState].filter(Boolean).join(", ");

  return (
    <main className="mx-auto max-w-[720px] px-6 py-12 md:px-8 md:py-16">
      <Link
        href={`/products/${slug}`}
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to product
      </Link>

      <header className="mb-8">
        <p className="text-label text-indigo mb-3 uppercase tracking-[2px]">haat trade · sample</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Hold it before you order.
        </h1>
        <p className="text-body text-stone mt-3">
          A single-unit sample at $1 USD. haat covers DHL Express shipping. Most samples arrive in
          3-7 business days.
        </p>
      </header>

      <Card>
        <div className="flex items-start gap-4">
          {hero?.type === "image" && hero.url && (
            <div className="border-mist h-20 w-20 flex-shrink-0 overflow-hidden rounded-card border">
              {/* biome-ignore lint/performance/noImgElement: Supabase Storage public URL */}
              <img src={hero.url} alt="" className="h-full w-full object-cover" />
            </div>
          )}
          <div>
            <p className="font-serif text-h4">{product.titleEn}</p>
            <p className="text-body-sm text-stone mt-1">
              From {product.sellerBusinessName ?? "the seller"}
              {location && ` · ${location}`}
            </p>
          </div>
        </div>
      </Card>

      <div className="my-6">
        {cap.ok ? (
          <p className="text-body-sm text-stone">
            <span className="text-ink font-medium">{cap.remaining}</span> of{" "}
            {SAMPLE_CAP_PER_30_DAYS} samples remaining in your 30-day window.
          </p>
        ) : (
          <Card>
            <p className="font-serif text-h4 text-madder">Cap reached</p>
            <p className="text-body-sm text-stone mt-2">{cap.reason}</p>
            <Link
              href="/b2b/rfq/new"
              className="text-body-sm text-indigo mt-3 inline-block underline-offset-4 hover:underline"
            >
              Place a bulk RFQ instead →
            </Link>
          </Card>
        )}
      </div>

      {cap.ok && <SampleRequestForm productId={product.id} />}
    </main>
  );
}
