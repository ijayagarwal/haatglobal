import { ArtisanStrip } from "@/components/buyer/home/ArtisanStrip";
import { CategoryPortals } from "@/components/buyer/home/CategoryPortals";
import { Hero } from "@/components/buyer/home/Hero";
import { ProductRow } from "@/components/buyer/home/ProductRow";
import { RecentlyViewedStrip } from "@/components/buyer/home/RecentlyViewedStrip";
import { WhyHaat } from "@/components/buyer/home/WhyHaat";
import { getProfile } from "@/lib/auth/session";
import { loadHomepageData } from "@/lib/buyer/homepage";
import { loadRecentlyViewedForHome } from "@/lib/view-history/read";
import { getWishlistProductIds } from "@/lib/wishlist/query";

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
  const [data, wishlistIds, recentlyViewed] = await Promise.all([
    loadHomepageData(),
    getWishlistProductIds(profile?.id ?? null),
    profile ? loadRecentlyViewedForHome(profile.id) : Promise.resolve([]),
  ]);
  const isAuthenticated = profile !== null;

  return (
    <>
      <Hero featuredCollection={data.heroCollection} featuredProduct={data.hero} />

      <RecentlyViewedStrip
        items={recentlyViewed}
        kicker="Continue browsing"
        headline="Where you left off."
      />

      <ProductRow
        kicker="GI Treasures"
        headline="Geographically protected. Honestly stamped."
        caption="A handful of GI-certified pieces — the brass mark next to the price is the Indian government's, not ours."
        items={data.giTreasures}
        wishlistIds={wishlistIds}
        isAuthenticated={isAuthenticated}
        ctaHref="/collections/gi-treasures"
        ctaLabel="All GI Treasures"
        priorityCount={4}
      />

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
      />

      <WhyHaat />

      <ArtisanStrip artisans={data.artisans} />
    </>
  );
}
