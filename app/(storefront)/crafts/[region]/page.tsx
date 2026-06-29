import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductGrid } from "@/components/buyer/category/ProductGrid";
import { getProfile } from "@/lib/auth/session";
import { findRegionBySlug, loadRegionProducts } from "@/lib/crafts/query";
import { MIN_REGION_PRODUCTS, regionIntro } from "@/lib/crafts/regions";
import { resolveCurrency } from "@/lib/preferences/currency";
import { breadcrumbJsonLd, itemListJsonLd } from "@/lib/seo/json-ld";
import { siteInfo } from "@/lib/site-info";
import { getWishlistProductIds } from "@/lib/wishlist/query";

type Params = Promise<{ region: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { region } = await params;
  const found = await findRegionBySlug(region);
  if (!found) return { title: "Crafts by region" };
  const intro = regionIntro(found.slug, found.displayName);
  const canonical = `${siteInfo.url}/crafts/${found.slug}`;
  // Thin-content guard: noindex until the region has enough listings to be
  // worth ranking. The page still renders + is linked from /crafts.
  const thin = found.count < MIN_REGION_PRODUCTS;
  return {
    title: intro.heading,
    description: intro.blurb.slice(0, 200),
    alternates: { canonical },
    robots: thin ? { index: false, follow: true } : undefined,
    openGraph: {
      title: intro.heading,
      description: intro.blurb.slice(0, 200),
      url: canonical,
      type: "website",
    },
  };
}

/**
 * /crafts/[region] — products by the maker's home state. Inventory-backed
 * (real listings) with a noindex guard while thin, so it's never a doorway.
 */
export default async function CraftRegionPage({ params }: { params: Params }) {
  const { region } = await params;
  const found = await findRegionBySlug(region);
  if (!found) notFound();

  const intro = regionIntro(found.slug, found.displayName);
  const profile = await getProfile();
  const [items, wishlistIds, currency] = await Promise.all([
    loadRegionProducts(found.states),
    getWishlistProductIds(profile?.id ?? null),
    resolveCurrency(),
  ]);

  const canonical = `${siteInfo.url}/crafts/${found.slug}`;
  const breadcrumbLd = breadcrumbJsonLd([
    { name: "Home", url: `${siteInfo.url}/` },
    { name: "Crafts", url: `${siteInfo.url}/crafts` },
    { name: intro.heading, url: canonical },
  ]);
  const itemListLd = itemListJsonLd(
    items
      .filter((i) => i.slug)
      .map((i) => ({ name: i.titleEn, url: `${siteInfo.url}/products/${i.slug}` })),
  );

  return (
    <article className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-14">
      {breadcrumbLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD from typed input via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
        />
      )}
      {itemListLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD from typed input via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListLd) }}
        />
      )}

      <nav aria-label="Breadcrumb" className="text-caption text-stone mb-6">
        <Link href="/crafts" className="hover:text-ink underline-offset-4 hover:underline">
          Crafts
        </Link>
        <span className="mx-1.5" aria-hidden>
          /
        </span>
        <span>{found.displayName}</span>
      </nav>

      <header className="mb-10 max-w-[680px]">
        <h1 className="font-serif text-h1 md:text-display text-ink mb-4 leading-[1.05] tracking-[-1px]">
          {intro.heading}
        </h1>
        <p className="text-stone text-[18px] leading-relaxed">{intro.blurb}</p>
      </header>

      <ProductGrid
        items={items}
        nextPageHref={null}
        wishlistIds={wishlistIds}
        isAuthenticated={profile !== null}
        displayCurrency={currency}
        empty={
          items.length === 0
            ? {
                headline: "This region is just getting started.",
                body: "Makers here are onboarding now. Browse the full catalogue in the meantime — new pieces land often.",
                clearAllHref: "/c",
              }
            : null
        }
      />

      <div className="border-mist text-body-sm text-stone mt-12 border-t pt-8">
        Explore more:{" "}
        <Link href="/crafts" className="text-ink underline underline-offset-4 hover:text-madder">
          all regions
        </Link>
        {" · "}
        <Link href="/c" className="text-ink underline underline-offset-4 hover:text-madder">
          browse by craft
        </Link>
        {" · "}
        <Link
          href="/guides/indian-crafts-by-region"
          className="text-ink underline underline-offset-4 hover:text-madder"
        >
          the craft-region guide
        </Link>
      </div>
    </article>
  );
}
