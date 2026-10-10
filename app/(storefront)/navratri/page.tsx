import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ProductCard } from "@/components/buyer/product/ProductCard";
import { NavratriHero } from "@/components/festive/NavratriHero";
import { NineNights } from "@/components/festive/NineNights";
import { getProfile } from "@/lib/auth/session";
import { isNavratriLive, navratriNightOn } from "@/lib/festive/navratri";
import { loadNavratriEdit } from "@/lib/festive/navratri-edit";
import { t } from "@/lib/i18n/t";
import { resolveCurrency } from "@/lib/preferences/currency";
import { siteInfo } from "@/lib/site-info";
import { getWishlistProductIds } from "@/lib/wishlist/query";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const live = isNavratriLive();
  return {
    title: t("navratri.metaTitle"),
    description: t("navratri.metaDescription"),
    alternates: { canonical: `${siteInfo.url}/navratri` },
    // A festival page that redirects away after 19 October shouldn't linger
    // in the index.
    robots: live ? undefined : { index: false, follow: true },
    openGraph: {
      title: t("navratri.metaTitle"),
      description: t("navratri.metaDescription"),
      url: `${siteInfo.url}/navratri`,
      type: "website",
    },
  };
}

/** Category fallbacks when a shelf (or the whole edit) has no pieces yet. */
const FALLBACK: Array<{ href: string; label: string }> = [
  { href: "/c/apparel", label: "Apparel" },
  { href: "/c/jewellery", label: "Jewellery" },
  { href: "/c/handwoven-textiles", label: "Handwoven textiles" },
  { href: "/c/art-craft", label: "Art & Craft" },
];

/**
 * /navratri — the festive edit. Lives only while the festival does: from
 * 20 October 00:00 IST (NAVRATRI_ENDS_AT) it redirects home.
 */
export default async function NavratriPage() {
  const now = new Date();
  if (!isNavratriLive(now)) redirect("/");

  const profile = await getProfile();
  const [shelves, wishlistIds, displayCurrency] = await Promise.all([
    loadNavratriEdit(12),
    getWishlistProductIds(profile?.id ?? null),
    resolveCurrency(),
  ]);
  const tonight = navratriNightOn(now);
  const tiles = shelves
    .flatMap((s) => s.items)
    .filter((i) => i.primaryPhoto && i.slug)
    .slice(0, 4)
    .map((i) => ({
      href: `/products/${i.slug}`,
      url: i.primaryPhoto?.url ?? "",
      alt: i.titleEn,
    }));
  const withItems = shelves.filter((s) => s.items.length > 0);

  return (
    <article>
      <NavratriHero tonight={tonight} tiles={tiles} />

      <div className="mx-auto max-w-[1280px] px-6 py-14 md:px-8 md:py-20">
        <section aria-labelledby="nine-nights" className="mb-16">
          <h2 id="nine-nights" className="font-serif text-h2 text-ink mb-2">
            {t("navratri.nightsTitle")}
          </h2>
          <p className="text-body-sm text-stone mb-6 max-w-2xl">{t("navratri.nightsCaption")}</p>
          <NineNights tonight={tonight} />
        </section>

        {withItems.length === 0 ? (
          <section className="border-mist bg-paper rounded-card border px-8 py-14 text-center">
            <h2 className="font-serif text-h3 text-ink mb-2">{t("navratri.emptyTitle")}</h2>
            <p className="text-body text-stone mb-6">{t("navratri.emptyBody")}</p>
            <div className="flex flex-wrap justify-center gap-3">
              {FALLBACK.map((f) => (
                <Link
                  key={f.href}
                  href={f.href}
                  className="border-mist text-ink hover:border-ink rounded-pill text-body-sm border px-4 py-2"
                >
                  {f.label}
                </Link>
              ))}
            </div>
          </section>
        ) : (
          withItems.map((shelf) => (
            <section
              key={shelf.key}
              id={shelf.key}
              aria-labelledby={`shelf-${shelf.key}`}
              className="mb-16 scroll-mt-24"
            >
              <header className="mb-6 max-w-2xl">
                <h2 id={`shelf-${shelf.key}`} className="font-serif text-h2 text-ink mb-2">
                  {shelf.title}
                </h2>
                <p className="text-body text-stone">{shelf.caption}</p>
              </header>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-6 sm:gap-y-6 lg:grid-cols-4">
                {shelf.items.map((item, i) => (
                  <li key={item.id}>
                    <ProductCard
                      item={item}
                      initialSaved={wishlistIds.has(item.id)}
                      isAuthenticated={profile !== null}
                      displayCurrency={displayCurrency}
                      priority={shelf === withItems[0] && i < 4}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </article>
  );
}
