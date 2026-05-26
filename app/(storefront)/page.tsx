import { ArtisanStrip } from "@/components/buyer/home/ArtisanStrip";
import { CategoryPortals } from "@/components/buyer/home/CategoryPortals";
import { Hero } from "@/components/buyer/home/Hero";
import { WhyHaat } from "@/components/buyer/home/WhyHaat";

/**
 * Buyer editorial home — Design System v2 §09 B-01.
 *
 * Phase 1 builds the editorial structure: hero, category portals, why-haat,
 * artisan strip. The data-driven sections (GI Treasures, Just landed,
 * Continue browsing) wire to seeded products in Phase 3 (P3.C076-080).
 */
export default function HomePage() {
  return (
    <>
      <Hero
        eyebrow="This week's collection"
        title="Stories woven by hand."
        subtitle="A collection of handwoven silks from looms that have made them for 400 years."
        ctaLabel="Explore the collection"
        ctaHref="/collections"
      />
      <CategoryPortals />
      <WhyHaat />
      <ArtisanStrip />
    </>
  );
}
