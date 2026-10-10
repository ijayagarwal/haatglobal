import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import type { NavratriNight } from "@/lib/festive/navratri";
import { t } from "@/lib/i18n/t";
import { NineNights } from "./NineNights";

export type HeroTile = { href: string; url: string; alt: string };

/**
 * Navratri hero — editorial, not a festival poster: Fraunces headline, the
 * nine nights as a strip of named colours, and real pieces from the edit as
 * the imagery (so it needs no admin uploads and always shows what's
 * actually for sale). Text-only when the edit has no photos yet.
 */
export function NavratriHero({
  tonight,
  tiles,
  headingLevel = "h1",
}: {
  tonight: NavratriNight | null;
  tiles: HeroTile[];
  /** h1 on /navratri; h2 on the homepage (which has its own h1 semantics). */
  headingLevel?: "h1" | "h2";
}) {
  const Heading = headingLevel;
  const mosaic = tiles.slice(0, 4);

  return (
    <section className="bg-bone-d">
      <div
        className={`mx-auto grid max-w-[1280px] items-center gap-10 px-6 py-12 md:px-8 md:py-20 ${
          mosaic.length > 0 ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : ""
        }`}
      >
        <div className="max-w-xl">
          <p className="text-label text-stone mb-4 uppercase tracking-[2px]">
            {t("navratri.kicker")}
          </p>
          <Heading className="font-serif text-h1 md:text-hero text-ink mb-6 leading-[1.05] tracking-[-1px] md:leading-[0.95] md:tracking-[-2.5px]">
            {t("navratri.title")}
          </Heading>
          <p className="text-body-lg text-ink/80 mb-8">{t("navratri.body")}</p>
          <div className="mb-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/navratri">{t("navratri.ctaShop")}</Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="/navratri#jewellery">{t("navratri.ctaJewellery")}</Link>
            </Button>
          </div>
          <NineNights tonight={tonight} compact />
        </div>

        {mosaic.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 md:gap-4">
            {mosaic.map((tile, i) => (
              <li
                key={tile.href}
                // Staggered columns read as an editorial spread, not a grid of thumbnails.
                className={i % 2 === 1 ? "translate-y-6 md:translate-y-10" : ""}
              >
                <Link
                  href={tile.href}
                  className="border-mist bg-paper group relative block aspect-[4/5] overflow-hidden rounded-card border"
                >
                  <Image
                    src={tile.url}
                    alt={tile.alt}
                    fill
                    priority={i < 2}
                    sizes="(min-width: 1024px) 300px, 45vw"
                    className="object-contain p-2 transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
