import type { Metadata } from "next";
import { ArtisanStrip } from "@/components/buyer/home/ArtisanStrip";
import { CategoryPortals } from "@/components/buyer/home/CategoryPortals";
import { Hero } from "@/components/buyer/home/Hero";
import { HeroSlideshow } from "@/components/buyer/home/HeroSlideshow";
import { ProductRow } from "@/components/buyer/home/ProductRow";
import { RecentlyViewedStrip } from "@/components/buyer/home/RecentlyViewedStrip";
import { RecognitionMarquee } from "@/components/buyer/home/RecognitionMarquee";
import { WhyHaat } from "@/components/buyer/home/WhyHaat";
import { getProfile } from "@/lib/auth/session";
import { loadHomepageData } from "@/lib/buyer/homepage";
import { loadHeroSlides, loadRecognitionLogos } from "@/lib/home/site-content";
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
  const [data, wishlistIds, recentlyViewed, currency, heroSlides, recognition] = await Promise.all([
    loadHomepageData(),
    getWishlistProductIds(profile?.id ?? null),
    profile ? loadRecentlyViewedForHome(profile.id) : Promise.resolve([]),
    resolveCurrency(),
    loadHeroSlides(),
    loadRecognitionLogos(),
  ]);
  const isAuthenticated = profile !== null;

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
      {heroSlides.length > 0 ? (
        <HeroSlideshow slides={heroSlides} />
      ) : (
        <Hero featuredCollection={data.heroCollection} featuredProduct={null} />
      )}

      {/* Trust band sits directly under the hero — it's answering "who are
          these people?", which is the question a first-time visitor has
          before they'll look at a price. */}
      <RecognitionMarquee logos={recognition} />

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
        priorityCount={4}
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
    </>
  );
}
