import { and, desc, eq, inArray } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductCard, type ProductCardItem } from "@/components/buyer/product/ProductCard";
import { getProfile } from "@/lib/auth/session";
import { shipsToCondition } from "@/lib/buyer/browse-sql";
import { db } from "@/lib/db/client";
import { categories, productMedia, products, sellers, users } from "@/lib/db/schema";
import { resolveCurrency } from "@/lib/preferences/currency";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { DESTINATION_GUIDES, destinationBySlug } from "@/lib/seo/destinations";
import { breadcrumbJsonLd, faqJsonLd, itemListJsonLd } from "@/lib/seo/json-ld";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { getWishlistProductIds } from "@/lib/wishlist/query";

type Params = Promise<{ country: string }>;

/**
 * /shipping-to/[country] — the destination landing pages.
 *
 * The organic query an export marketplace can actually win isn't
 * "handicrafts" (owned by Etsy and Amazon) but the shipping-qualified long
 * tail: "buy Indian handicrafts in the USA", "Indian handloom delivered to
 * Australia". Those searchers know what they want and are asking whether
 * they can get it — the question this marketplace answers better than a
 * generalist does.
 *
 * Each page answers it concretely: real delivery windows, that market's duty
 * treatment, the categories that corridor buys, and live products that
 * actually ship there. FAQ + ItemList + Breadcrumb JSON-LD give the answers
 * a shot at a rich result.
 */
export async function generateStaticParams() {
  return DESTINATION_GUIDES.map((d) => ({ country: d.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { country } = await params;
  const guide = destinationBySlug(country);
  if (!guide) return { title: "Shipping" };

  const title = `Buy Indian Handicrafts in ${guide.country} — Delivered from India`;
  const description = `Shop handmade Indian textiles, jewellery and home craft delivered to ${guide.theCountry} in ${guide.deliveryDays[0]}–${guide.deliveryDays[1]} days. Verified makers, prices in ${guide.currency}, duties quoted before you pay.`;
  const canonical = `${siteInfo.url}/shipping-to/${guide.slug}`;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { title, description, url: canonical, type: "website" },
  };
}

export default async function ShippingToPage({ params }: { params: Params }) {
  const { country } = await params;
  const guide = destinationBySlug(country);
  if (!guide) notFound();

  const profile = await getProfile();
  const [displayCurrency, wishlistIds] = await Promise.all([
    resolveCurrency(),
    getWishlistProductIds(profile?.id ?? null),
  ]);

  // Products that genuinely ship to this destination. A landing page that
  // lists pieces the buyer can't actually receive is worse than no page.
  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      basePriceInr: products.basePriceInr,
      giTagCertified: products.giTagCertified,
      giTagRegion: products.giTagRegion,
      exportReadinessScore: products.exportReadinessScore,
      bulkOnly: products.bulkOnly,
      sellerTier: sellers.tier,
      sellerName: users.name,
      sellerBusinessName: sellers.businessName,
      sellerCity: sellers.city,
      sellerState: sellers.state,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(
      and(
        eq(products.status, "published"),
        // No ship-to list = ships everywhere haat serves (lib/buyer/browse-sql).
        shipsToCondition(guide.code),
      ),
    )
    .orderBy(desc(products.exportReadinessScore), desc(products.publishedAt))
    .limit(12);

  const ids = rows.map((r) => r.id);
  const mediaRows =
    ids.length === 0
      ? []
      : await db
          .select({
            productId: productMedia.productId,
            storagePath: productMedia.storagePath,
            url: productMedia.url,
            alt: productMedia.alt,
          })
          .from(productMedia)
          .where(and(inArray(productMedia.productId, ids), eq(productMedia.isPrimary, true)));
  const photoByProduct = new Map(
    mediaRows.map((m) => [
      m.productId,
      { url: m.url ?? productPhotoPublicUrl(m.storagePath), alt: m.alt ?? "" },
    ]),
  );

  const items: ProductCardItem[] = rows.map((r) => ({
    id: r.id,
    slug: r.slug ?? "",
    titleEn: r.titleEn,
    basePriceInr: r.basePriceInr,
    giTagCertified: r.giTagCertified,
    giTagRegion: r.giTagRegion,
    exportReadinessScore: r.exportReadinessScore,
    sellerTier: r.sellerTier,
    sellerName: sellerDisplayName({
      businessName: r.sellerBusinessName,
      personalName: r.sellerName,
    }),
    sellerLocation:
      r.sellerCity && r.sellerState
        ? `${r.sellerCity}, ${r.sellerState}`
        : (r.sellerCity ?? r.sellerState ?? null),
    primaryPhoto: photoByProduct.get(r.id) ?? null,
    bulkOnly: r.bulkOnly,
  }));

  const categoryRows = await db
    .select({ slug: categories.slug, nameEn: categories.nameEn })
    .from(categories)
    .where(and(eq(categories.active, true), inArray(categories.slug, guide.popularCategories)));

  const faqs = [
    {
      question: `How long does delivery from India to ${guide.country} take?`,
      answer: `Most orders reach ${guide.theCountry} in ${guide.deliveryDays[0]}–${guide.deliveryDays[1]} days once the maker has packed them. Every order is tracked door to door, and made-to-order pieces show their crafting time on the listing before you buy.`,
    },
    {
      question: `Do I pay customs duty on Indian goods in ${guide.country}?`,
      answer: guide.dutyNote,
    },
    {
      question: `What currency will I be charged in?`,
      answer: `Prices display in ${guide.currency} and you're charged in it. The exchange rate is applied when you see the price, not silently at settlement.`,
    },
    {
      question: `Are the sellers verified?`,
      answer: `Yes. Every seller on haat is identity-verified before they can list, and each piece names the maker and their workshop. GI-certified pieces carry the Indian government's Geographical Indication mark, which we verify against the registry rather than take on trust.`,
    },
    {
      question: `Can I return something to India if it isn't right?`,
      answer: `Yes — returns are handled through haat rather than left between you and a workshop 7,000km away. The window and process are on our returns policy.`,
    },
  ];

  const faqLd = faqJsonLd(faqs);
  const itemListLd = itemListJsonLd(
    items
      .filter((i) => i.slug)
      .map((i) => ({ name: i.titleEn, url: `${siteInfo.url}/products/${i.slug}` })),
  );
  const breadcrumbLd = breadcrumbJsonLd([
    { name: "Home", url: siteInfo.url },
    { name: `Shipping to ${guide.country}`, url: `${siteInfo.url}/shipping-to/${guide.slug}` },
  ]);

  return (
    <main className="mx-auto max-w-[1280px] px-6 py-12 md:px-8 md:py-16">
      {[faqLd, itemListLd, breadcrumbLd].map((ld, i) =>
        ld ? (
          <script
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length literal array, never reordered
            key={i}
            type="application/ld+json"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: typed payload via lib/seo/json-ld
            dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }}
          />
        ) : null,
      )}

      <header className="mb-10 max-w-3xl">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">
          India → {guide.country}
        </p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Indian craft, delivered to {guide.theCountry}.
        </h1>
        <p className="text-body text-stone mt-4 leading-relaxed">
          Handwoven textiles, jewellery, and home pieces made by verified Indian makers — shipped
          direct to {guide.theCountry} in {guide.deliveryDays[0]}–{guide.deliveryDays[1]} days,
          priced in {guide.currency}, with duties and taxes quoted before you pay rather than
          collected at your door.
        </p>
      </header>

      <section className="border-mist bg-paper rounded-card mb-12 grid gap-6 border p-6 sm:grid-cols-3">
        <Fact label="Delivery" value={`${guide.deliveryDays[0]}–${guide.deliveryDays[1]} days`} />
        <Fact label="Priced in" value={guide.currency} />
        <Fact label="Duties" value="Quoted before payment" />
      </section>

      {categoryRows.length > 0 && (
        <section className="mb-12">
          <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">
            What {guide.demonym} buyers order most
          </h2>
          <ul className="flex flex-wrap gap-2">
            {categoryRows.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/c/${c.slug}`}
                  className="border-mist text-ink hover:border-ink inline-flex min-h-11 items-center rounded-pill border px-4 py-2 text-body-sm transition-colors"
                >
                  {c.nameEn}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {items.length > 0 && (
        <section className="mb-14">
          <h2 className="font-serif text-h2 text-ink mb-1 leading-tight">
            Ready to ship to {guide.country}
          </h2>
          <p className="text-body-sm text-stone mb-6">
            Every piece here already ships to {guide.theCountry}.
          </p>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-6 sm:gap-y-6 lg:grid-cols-4">
            {items.map((item) => (
              <li key={item.id}>
                <ProductCard
                  item={item}
                  initialSaved={wishlistIds.has(item.id)}
                  isAuthenticated={profile !== null}
                  displayCurrency={displayCurrency}
                />
              </li>
            ))}
          </ul>
          <Link
            href="/search"
            className="text-body-sm text-ink mt-8 inline-flex underline-offset-4 hover:underline"
          >
            Browse everything that ships to {guide.country} →
          </Link>
        </section>
      )}

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-6 leading-tight">
          Buying from India, answered
        </h2>
        <dl className="border-mist bg-paper rounded-card divide-mist divide-y border">
          {faqs.map((f) => (
            <div key={f.question} className="p-5">
              <dt className="font-serif text-h4 text-ink mb-1.5">{f.question}</dt>
              <dd className="text-body-sm text-stone leading-relaxed">{f.answer}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h2 className="font-serif text-h3 text-ink mb-4">We also ship to</h2>
        <ul className="flex flex-wrap gap-2">
          {DESTINATION_GUIDES.filter((d) => d.slug !== guide.slug).map((d) => (
            <li key={d.slug}>
              <Link
                href={`/shipping-to/${d.slug}`}
                className="border-mist text-stone hover:border-ink hover:text-ink inline-flex min-h-11 items-center rounded-pill border px-4 py-2 text-body-sm transition-colors"
              >
                {d.country}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">{label}</p>
      <p className="font-serif text-h4 text-ink">{value}</p>
    </div>
  );
}
