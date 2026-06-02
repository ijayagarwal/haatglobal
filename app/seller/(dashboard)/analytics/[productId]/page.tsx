import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products, sellers } from "@/lib/db/schema";
import { loadProductDrill } from "@/lib/seller/analytics-queries";
import { formatWindowDate, parseAnalyticsWindow } from "@/lib/seller/analytics-window";

export const metadata = {
  title: "Product analytics",
  robots: { index: false, follow: false },
};

type Params = Promise<{ productId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /seller/analytics/[productId] — Plan P5.C073.
 *
 * Per-product funnel: lifetime views → windowed orders → GMV →
 * conversion. The funnel is intentionally narrow (3 bars) because
 * we don't yet track add-to-cart events at the product level —
 * the moment those exist (Phase 2 instrumentation polish) this
 * page extends without UX churn.
 */
export default async function ProductAnalyticsPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { productId } = await params;
  const profile = await requireSeller(`/seller/analytics/${productId}`);

  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) notFound();

  // Cross-tenant guard — the product must belong to this seller.
  const [product] = await db
    .select({ id: products.id, titleEn: products.titleEn, slug: products.slug })
    .from(products)
    .where(and(eq(products.id, productId), eq(products.sellerId, seller.id)))
    .limit(1);
  if (!product) notFound();

  const raw = await searchParams;
  const window = parseAnalyticsWindow({
    window: typeof raw.window === "string" ? raw.window : undefined,
    from: typeof raw.from === "string" ? raw.from : undefined,
    to: typeof raw.to === "string" ? raw.to : undefined,
  });

  const drill = await loadProductDrill({
    sellerId: seller.id,
    productId,
    start: window.start,
    end: window.end,
  });
  if (!drill) notFound();

  const conversionBarFraction = Math.max(0.02, drill.conversion ?? 0);
  const ordersBarFraction = drill.views > 0 ? Math.max(0.02, drill.orders / drill.views) : 0;

  return (
    <div className="mx-auto max-w-[840px]">
      <Link
        href={`/seller/analytics?window=${window.key}`}
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to analytics
      </Link>

      <header className="mb-8">
        <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
          {window.label} · from {formatWindowDate(window.start)}
        </p>
        <h1 className="font-serif text-h1 leading-tight">{product.titleEn}</h1>
        {product.slug && (
          <Link
            href={`/products/${product.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-body-sm text-stone hover:text-ink mt-2 inline-block underline-offset-4 hover:underline"
          >
            View public page →
          </Link>
        )}
      </header>

      <Card>
        <h2 className="font-serif text-h3 mb-4">Funnel</h2>
        <ul className="flex flex-col gap-5">
          <FunnelBar
            label="Lifetime views"
            value={drill.views.toLocaleString("en-US")}
            fraction={1}
          />
          <FunnelBar
            label="Orders in window"
            value={drill.orders.toLocaleString("en-US")}
            fraction={ordersBarFraction}
          />
          <FunnelBar
            label="Conversion"
            value={drill.conversion != null ? `${(drill.conversion * 100).toFixed(1)}%` : "—"}
            fraction={conversionBarFraction}
            colour="indigo"
          />
        </ul>

        <dl className="border-mist mt-6 grid grid-cols-2 gap-y-3 border-t pt-6 text-body-sm md:grid-cols-3">
          <Row label="GMV in window" value={`$${(drill.gmvUsdMinor / 100).toFixed(2)}`} />
          <Row
            label="Avg order"
            value={
              drill.orders > 0 ? `$${(drill.gmvUsdMinor / drill.orders / 100).toFixed(2)}` : "—"
            }
          />
          <Row
            label="Window"
            value={`${formatWindowDate(window.start)} → ${formatWindowDate(window.end)}`}
          />
        </dl>
      </Card>
    </div>
  );
}

function FunnelBar({
  label,
  value,
  fraction,
  colour = "ink",
}: {
  label: string;
  value: string;
  fraction: number;
  colour?: "ink" | "indigo";
}) {
  const bgClass = colour === "indigo" ? "bg-indigo" : "bg-ink";
  return (
    <li>
      <div className="mb-1 flex items-baseline justify-between">
        <p className="text-label text-stone uppercase tracking-[1.5px]">{label}</p>
        <p className="font-serif text-h4 tabular-nums">{value}</p>
      </div>
      <div className="bg-mist h-2 overflow-hidden rounded-full">
        <div
          className={`${bgClass} h-full`}
          style={{ width: `${Math.min(100, fraction * 100)}%` }}
          aria-hidden
        />
      </div>
    </li>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-label text-stone uppercase tracking-[1.5px]">{label}</dt>
      <dd className="text-body-sm text-ink mt-0.5 font-medium tabular-nums">{value}</dd>
    </div>
  );
}
