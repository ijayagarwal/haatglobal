import Link from "next/link";
import { Button } from "@/components/ui/Button";
import type { HeroProduct } from "@/lib/buyer/homepage";

/**
 * Home hero — Design System v2 §09 B-01.
 *
 * Two modes:
 *
 *   1. Featured product (preferred, when data is available) — overlay
 *      templates from a real published, GI-certified product: seller +
 *      region drive the editorial copy, photo backs the full bleed,
 *      "Bring this home" routes to the product page.
 *
 *   2. Fallback (no eligible product yet) — typography-forward on a
 *      bone-darker canvas with a single ink CTA to the catalogue.
 *      Keeps the surface honest when the catalogue is empty.
 *
 * featured_collections-driven hero (CMS-lite, P6.C016-020) replaces
 * mode 1 once the collections schema lands. The shape of this component
 * doesn't change.
 */
export function Hero({ featured }: { featured: HeroProduct | null }) {
  if (!featured) {
    return (
      <section className="bg-bone-d relative flex min-h-[60vh] items-end overflow-hidden">
        <div className="mx-auto w-full max-w-[1280px] px-6 py-16 md:px-8 md:py-24">
          <p className="text-label text-stone mb-4 uppercase">Made in India</p>
          <h1 className="font-serif text-hero text-ink max-w-3xl leading-[0.95] tracking-[-3px]">
            Stories woven by hand.
          </h1>
          <p className="text-stone mt-6 max-w-xl font-serif text-[20px] italic">
            A premium global marketplace that happens to specialise in India.
          </p>
          <div className="mt-8">
            <Button asChild size="lg">
              <Link href="/c/handwoven-textiles">Browse the haat</Link>
            </Button>
          </div>
        </div>
      </section>
    );
  }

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
      style={
        photoUrl
          ? {
              backgroundImage: `linear-gradient(to top, rgba(20,17,12,0.65), rgba(20,17,12,0.05)), url(${photoUrl})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : { backgroundColor: "var(--color-bone-d)" }
      }
    >
      <div className="mx-auto w-full max-w-[1280px] px-6 py-16 md:px-8 md:py-24">
        <p className={`text-label mb-4 uppercase ${photoUrl ? "text-paper/80" : "text-stone"}`}>
          This week's feature
        </p>
        <h1
          className={`font-serif text-hero max-w-3xl leading-[0.95] tracking-[-3px] ${
            photoUrl ? "text-paper" : "text-ink"
          }`}
        >
          {featured.titleEn}
        </h1>
        <p
          className={`mt-6 max-w-xl font-serif text-[20px] italic ${
            photoUrl ? "text-paper/90" : "text-stone"
          }`}
        >
          {subtitle}
        </p>
        <div className="mt-8">
          <Button asChild size="lg">
            <Link href={`/products/${featured.slug}`}>Bring this home</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
