import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import type { HeroCollection, HeroProduct } from "@/lib/buyer/homepage";

/**
 * Shared `sizes` hint for the hero image — full-bleed, capped at
 * the 1280px max-width container. P6.C024.
 */
const HERO_SIZES = "(min-width: 1280px) 1280px, 100vw";

/**
 * Home hero — Design System v2 §09 B-01.
 *
 * Three modes (in priority order):
 *
 *   1. Featured collection (preferred when one is published) —
 *      magazine-cover treatment driving buyers into a curator's view.
 *      "Explore the collection" → /collections/[slug].
 *   2. Featured product (fallback) — full-bleed photo + overlay
 *      templated from {seller, region, location}. "Bring this home"
 *      → /products/[slug]. The Phase-3 P3.C076 rule before
 *      collections shipped; kept as a graceful step-down.
 *   3. Static fallback (catalogue empty / collections-less) —
 *      bone-darker canvas + "Stories woven by hand." + Browse button.
 *
 * Collection vs product is decided by `loadHomepageData` — the page
 * passes both; this picks the first that exists.
 */
export function Hero({
  featuredCollection,
  featuredProduct,
}: {
  featuredCollection: HeroCollection | null;
  featuredProduct: HeroProduct | null;
}) {
  if (featuredCollection) {
    return <CollectionHero featured={featuredCollection} />;
  }
  if (featuredProduct) {
    return <ProductHero featured={featuredProduct} />;
  }
  return <StaticHero />;
}

function CollectionHero({ featured }: { featured: HeroCollection }) {
  const photoUrl = featured.heroImageUrl;
  const tint = featured.heroOverlayTint ?? "var(--color-bone-d)";
  return (
    <section
      className="relative flex min-h-[70vh] items-end overflow-hidden"
      style={photoUrl ? undefined : { backgroundColor: tint }}
    >
      {photoUrl && (
        <>
          <Image
            src={photoUrl}
            alt=""
            fill
            priority
            sizes={HERO_SIZES}
            className="object-cover -z-10"
          />
          <div
            aria-hidden
            className="absolute inset-0 -z-10"
            style={{
              background: "linear-gradient(to top, rgba(20,17,12,0.65), rgba(20,17,12,0.05))",
            }}
          />
        </>
      )}
      <div className="mx-auto w-full max-w-[1280px] px-6 py-12 md:px-8 md:py-24">
        <p className={`text-label mb-4 uppercase ${photoUrl ? "text-paper/80" : "text-stone"}`}>
          {featured.kicker ?? "Collection"}
        </p>
        <h1
          className={`font-serif text-h1 md:text-hero max-w-3xl leading-[1.05] md:leading-[0.95] tracking-[-1px] md:tracking-[-3px] ${
            photoUrl ? "text-paper" : "text-ink"
          }`}
        >
          {featured.nameEn}
        </h1>
        {featured.introEn && (
          <p
            className={`mt-5 md:mt-6 max-w-xl font-serif text-[17px] md:text-[20px] italic line-clamp-3 leading-snug ${
              photoUrl ? "text-paper/90" : "text-stone"
            }`}
          >
            {featured.introEn}
          </p>
        )}
        <div className="mt-7 md:mt-8">
          <Button asChild size="lg">
            <Link href={`/collections/${featured.slug}`}>Explore the collection</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

function ProductHero({ featured }: { featured: HeroProduct }) {
  const location =
    featured.sellerCity && featured.sellerState
      ? `${featured.sellerCity}, ${featured.sellerState}`
      : (featured.sellerCity ?? featured.sellerState ?? "India");
  const subtitle = featured.giRegion
    ? `${featured.giRegion} · from ${featured.sellerName}, ${location}.`
    : `From ${featured.sellerName}, ${location}.`;
  const photoUrl = featured.photoUrl;

  return (
    <section
      className="relative flex min-h-[70vh] items-end overflow-hidden"
      style={photoUrl ? undefined : { backgroundColor: "var(--color-bone-d)" }}
    >
      {photoUrl && (
        <>
          <Image
            src={photoUrl}
            alt=""
            fill
            priority
            sizes={HERO_SIZES}
            className="object-cover -z-10"
          />
          <div
            aria-hidden
            className="absolute inset-0 -z-10"
            style={{
              background: "linear-gradient(to top, rgba(20,17,12,0.65), rgba(20,17,12,0.05))",
            }}
          />
        </>
      )}
      <div className="mx-auto w-full max-w-[1280px] px-6 py-12 md:px-8 md:py-24">
        <p className={`text-label mb-4 uppercase ${photoUrl ? "text-paper/80" : "text-stone"}`}>
          This week's feature
        </p>
        <h1
          className={`font-serif text-h1 md:text-hero max-w-3xl leading-[1.05] md:leading-[0.95] tracking-[-1px] md:tracking-[-3px] ${
            photoUrl ? "text-paper" : "text-ink"
          }`}
        >
          {featured.titleEn}
        </h1>
        <p
          className={`mt-5 md:mt-6 max-w-xl font-serif text-[17px] md:text-[20px] italic leading-snug ${
            photoUrl ? "text-paper/90" : "text-stone"
          }`}
        >
          {subtitle}
        </p>
        <div className="mt-7 md:mt-8">
          <Button asChild size="lg">
            <Link href={`/products/${featured.slug}`}>Bring this home</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

function StaticHero() {
  return (
    <section className="bg-bone-d relative flex min-h-[60vh] items-end overflow-hidden">
      <div className="mx-auto w-full max-w-[1280px] px-6 py-12 md:px-8 md:py-24">
        <p className="text-label text-stone mb-4 uppercase">Made in India</p>
        <h1 className="font-serif text-h1 md:text-hero text-ink max-w-3xl leading-[1.05] md:leading-[0.95] tracking-[-1px] md:tracking-[-3px]">
          Stories woven by hand.
        </h1>
        <p className="text-stone mt-5 md:mt-6 max-w-xl font-serif text-[17px] md:text-[20px] italic leading-snug">
          A premium global marketplace for products made in India — verified sellers, honest prices,
          stories you can trust.
        </p>
        <div className="mt-7 md:mt-8">
          <Button asChild size="lg">
            {/* The whole catalogue, not one category — "Browse the haat"
                promised the market, but landed on handwoven textiles. */}
            <Link href="/c">Browse the haat</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
