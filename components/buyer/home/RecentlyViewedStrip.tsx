import Link from "next/link";
import type { RecentlyViewedCard } from "@/lib/view-history/read";

/**
 * <RecentlyViewedStrip /> — Plan P5.C062-063.
 *
 * Quieter than ProductRow. Horizontal scroll-snap row of small
 * thumb + title cards. Two homes:
 *   • Buyer home — "Continue browsing" section
 *   • Category page — "Recently viewed" strip at the top
 *
 * Silent on empty — the section disappears rather than render a
 * placeholder. New buyers + buyers who haven't viewed anything in
 * the 90-day window see no strip at all.
 */
export function RecentlyViewedStrip({
  items,
  kicker = "Continue browsing",
  headline,
}: {
  items: RecentlyViewedCard[];
  kicker?: string;
  headline?: string;
}) {
  if (items.length === 0) return null;

  return (
    <section className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-12">
      <header className="mb-6">
        <p className="text-label text-stone mb-2 uppercase tracking-[2px]">{kicker}</p>
        {headline && <h2 className="font-serif text-h3 text-ink leading-tight">{headline}</h2>}
      </header>

      <ul className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 md:gap-6">
        {items.map((item) => (
          <li key={item.productId} className="snap-start shrink-0">
            <Link
              href={item.slug ? `/products/${item.slug}` : "#"}
              className="group block w-[160px] md:w-[200px]"
            >
              <div className="border-mist bg-paper aspect-[4/5] overflow-hidden rounded-card border">
                {item.heroUrl ? (
                  // biome-ignore lint/performance/noImgElement: external Supabase Storage URL
                  <img
                    src={item.heroUrl}
                    alt=""
                    className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]"
                    loading="lazy"
                  />
                ) : (
                  <div className="bg-bone-d h-full w-full" />
                )}
              </div>
              <p className="text-body-sm text-ink mt-3 line-clamp-2 leading-snug">{item.titleEn}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
