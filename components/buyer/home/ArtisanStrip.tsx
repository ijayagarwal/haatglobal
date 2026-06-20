import Image from "next/image";
import Link from "next/link";
import type { HomepageArtisan } from "@/lib/buyer/homepage";

/**
 * "In their own words." — Design System v2 §09 B-01 section 3.
 *
 * Horizontal scroll-snap row of artisan story cards. Up to 6 sellers with
 * a published story, newest stories first (per loadHomepageData). Each
 * card → /sellers/[slug]. Mobile: snaps card-by-card; desktop: 4 visible.
 *
 * Silent on empty — when no sellers have published stories yet, the
 * section doesn't render. The Phase-1 "stories are being written" empty
 * state is gone now that we have real seeded sellers.
 */
export function ArtisanStrip({ artisans }: { artisans: HomepageArtisan[] }) {
  if (artisans.length === 0) return null;

  return (
    <section className="mx-auto max-w-[1280px] px-6 py-20 md:px-8 md:py-24">
      <header className="mb-8 flex items-end justify-between gap-4">
        <div>
          <p className="text-label text-stone mb-3 uppercase tracking-[2px]">From the haat</p>
          <h2 className="font-serif text-h2 text-ink leading-tight">In their own words.</h2>
          <p className="text-body text-stone mt-2 max-w-prose">The makers behind the work.</p>
        </div>
        <Link
          href="/stories"
          className="text-body-sm text-ink hidden underline-offset-4 hover:underline md:inline"
        >
          All stories →
        </Link>
      </header>

      <ul
        className="snap-x snap-mandatory -mx-6 flex gap-5 overflow-x-auto px-6 pb-4 md:-mx-8 md:px-8"
        aria-label="Artisan stories"
      >
        {artisans.map((a) => (
          <li key={a.slug} className="snap-start w-[78vw] shrink-0 sm:w-[44vw] md:w-[300px]">
            <Link href={`/sellers/${a.slug}`} className="group block">
              <div className="border-mist bg-bone-d rounded-card relative mb-4 aspect-[4/5] overflow-hidden border">
                {a.portraitUrl ? (
                  <Image
                    src={a.portraitUrl}
                    alt={`Portrait of ${a.name}`}
                    fill
                    sizes="(min-width: 768px) 300px, (min-width: 640px) 44vw, 78vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                  />
                ) : (
                  // No portrait yet — a serif monogram on the bone tint so the
                  // slot reads as a deliberate plate, not an empty card.
                  <div className="bg-bone-d flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center">
                    <span aria-hidden className="font-serif text-stone/55 text-[56px] leading-none">
                      {a.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="text-stone text-caption uppercase tracking-[1.5px]">
                      {a.craft ?? "Maker"}
                    </span>
                  </div>
                )}
              </div>
              <p className="text-caption text-stone uppercase tracking-[1.5px]">
                {a.city && a.state ? `${a.city}, ${a.state}` : (a.city ?? a.state ?? "India")}
              </p>
              <h3 className="font-serif text-h4 text-ink group-hover:text-madder leading-tight transition-colors">
                {a.name}
              </h3>
              {a.craft && <p className="text-body-sm text-stone mt-1">{a.craft}</p>}
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-6 text-center md:hidden">
        <Link href="/stories" className="text-body-sm text-ink underline underline-offset-4">
          All stories →
        </Link>
      </div>
    </section>
  );
}
