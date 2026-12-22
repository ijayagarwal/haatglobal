import type { Metadata } from "next";
import { ArtisanStrip } from "@/components/buyer/home/ArtisanStrip";
import { CategoryPortals } from "@/components/buyer/home/CategoryPortals";
import { GangesBand } from "@/components/buyer/home/GangesBand";
import { Hero } from "@/components/buyer/home/Hero";
import { HeroSlideshow } from "@/components/buyer/home/HeroSlideshow";
import { ProductRow } from "@/components/buyer/home/ProductRow";
import { RecentlyViewedStrip } from "@/components/buyer/home/RecentlyViewedStrip";
import { RecognitionMarquee } from "@/components/buyer/home/RecognitionMarquee";
import { WhyHaat } from "@/components/buyer/home/WhyHaat";
import { NavratriHero } from "@/components/festive/NavratriHero";
import { getProfile } from "@/lib/auth/session";
import { loadHomepageData } from "@/lib/buyer/homepage";
import { isNavratriLive, navratriNightOn } from "@/lib/festive/navratri";
import { loadNavratriEdit } from "@/lib/festive/navratri-edit";
import { loadHeroSlides, loadRecognitionLogos } from "@/lib/home/site-content";
import { t } from "@/lib/i18n/t";
import { resolveCurrency } from "@/lib/preferences/currency";
import { siteInfo } from "@/lib/site-info";
import { loadRecentlyViewedForHome } from "@/lib/view-history/read";
import { getWishlistProductIds } from "@/lib/wishlist/query";

// Explicit self-canonical for the homepage so query-string variants
// (utm tags, etc.) consolidate to the bare apex URL. Title + description
// come from the root layout's defaults.
export const metadata: Metadata = {
  alternates: { canonical: siteInfo.url },
};

/**
 * Buyer editorial home — Design System v2 §09 B-01.
 *
 * Real data per Phase 3 (P3.C076-080): hero from the top-ERS GI product,
 * GI Treasures from the four best GI listings, Just landed from the
 * latest eight published, From-the-haat strip from sellers with a
 * published story.
 *
 * Fan-out: one homepage data round (loadHomepageData) + one wishlist IDs
 * lookup. Promise.all keeps the cold-render under the 2.5s LCP budget
 * per Build Spec §17.1.
 */
export default async function HomePage() {
  const profile = await getProfile();
  // Navratri: the festive hero + edit take the top of the page until the
  // ninth night ends; then the admin slideshow returns by itself.
  const now = new Date();
  const festive = isNavratriLive(now);
  const [data, wishlistIds, recentlyViewed, currency, heroSlides, recognition, navratriShelves] =
    await Promise.all([
      loadHomepageData(),
      getWishlistProductIds(profile?.id ?? null),
      profile ? loadRecentlyViewedForHome(profile.id) : Promise.resolve([]),
      resolveCurrency(),
      loadHeroSlides(),
      loadRecognitionLogos(),
      festive ? loadNavratriEdit(8) : Promise.resolve([]),
    ]);
  const isAuthenticated = profile !== null;
  // One row across the shelves, taken in turns so it shows the edit's range.
  const navratriRow = [];
  for (let i = 0; navratriRow.length < 8 && i < 8; i++) {
    for (const shelf of navratriShelves) {
      const item = shelf.items[i];
      if (item && navratriRow.length < 8) navratriRow.push(item);
    }
  }
  const navratriTiles = navratriRow
    .filter((i) => i.primaryPhoto && i.slug)
    .slice(0, 4)
    .map((i) => ({ href: `/products/${i.slug}`, url: i.primaryPhoto?.url ?? "", alt: i.titleEn }));

  return (
    <>
      {/*
       * Hero — only featured collection or the static brand frame. The
       * earlier "top-ERS GI product becomes the hero" fallback made the
       * whole storefront read as a GI-only marketplace, which we aren't.
       * GI Treasures lives further down as one section among many.
       */}
      {/* Admin-managed slideshow when there are live slides; the original
          collection/static hero remains the fallback so the homepage is
          never blank before the first slide is added. */}
      {festive ? (
        <NavratriHero tonight={navratriNightOn(now)} tiles={navratriTiles} />
      ) : heroSlides.length > 0 ? (
        <HeroSlideshow slides={heroSlides} />
      ) : (
        <Hero featuredCollection={data.heroCollection} featuredProduct={null} />
      )}

      {/* The hero's lower edge: overseas visitors who want something haat
          doesn't list are pointed at Ganges, the team's shop-from-India
          service. UTM-tagged so those leads are visible on Ganges. */}
      <GangesBand />

      {festive && navratriRow.length > 0 && (
        <ProductRow
          kicker={t("navratri.rowKicker")}
          headline={t("navratri.rowHeadline")}
          caption={t("navratri.rowCaption")}
          items={navratriRow}
          wishlistIds={wishlistIds}
          isAuthenticated={isAuthenticated}
          ctaHref="/navratri"
          ctaLabel={t("navratri.rowCta")}
          priorityCount={4}
          displayCurrency={currency}
        />
      )}

      <RecentlyViewedStrip
        items={recentlyViewed}
        kicker="Continue browsing"
        headline="Where you left off."
      />

      {/*
       * Categories lead so a first-time visitor sees the breadth of what
       * haat sells (textiles, home, spice, jewellery, …) before any one
       * curated cohort takes over the page.
       */}
      <CategoryPortals />

      <ProductRow
        kicker="Just landed"
        headline="New on the haat this week."
        caption="The most recent listings from the makers' looms, kilns, and farms."
        items={data.justLanded}
        wishlistIds={wishlistIds}
        isAuthenticated={isAuthenticated}
        ctaHref="/search"
        ctaLabel="Browse everything"
        priorityCount={festive ? 0 : 4}
        displayCurrency={currency}
      />

      <WhyHaat />

      <ArtisanStrip artisans={data.artisans} />

      {/*
       * GI Treasures is a curated cohort, not the lead. Position it after
       * the brand value-prop + artisan strip so it reads as "and we also
       * curate the rare, government-stamped pieces" rather than "this is
       * a GI-only marketplace".
       */}
      <ProductRow
        kicker="GI Treasures"
        headline="Geographically protected. Honestly stamped."
        caption="A curated cohort of GI-certified pieces — the brass mark next to the price is the Indian government's, not ours."
        items={data.giTreasures}
        wishlistIds={wishlistIds}
        isAuthenticated={isAuthenticated}
        ctaHref="/collections/gi-treasures"
        ctaLabel="All GI Treasures"
        displayCurrency={currency}
      />

      {/* Recognition sits at the foot of the page, just above the footer:
          it's reassurance for someone who has already looked at the goods,
          not a gate in front of them. */}
      <RecognitionMarquee logos={recognition} />
    </>
  );
}
