import type { Metadata } from "next";
import Link from "next/link";
import { loadPublishedRegions } from "@/lib/crafts/query";
import { regionIntro } from "@/lib/crafts/regions";
import { itemListJsonLd } from "@/lib/seo/json-ld";
import { siteInfo } from "@/lib/site-info";

const TITLE = "Indian crafts by region";
const DESCRIPTION =
  "Browse handmade Indian crafts by the maker's home state — Rajasthan, Kashmir, Tamil Nadu, Gujarat, Bengal and more. Verified makers, clear prices, shipped to your door.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${siteInfo.url}/crafts` },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${siteInfo.url}/crafts`,
    type: "website",
  },
};

/**
 * /crafts — discovery hub that groups the catalogue by the maker's home
 * state. Inventory-backed: only regions with published products appear, and
 * each region page noindexes itself until it has enough listings.
 */
export default async function CraftsIndexPage() {
  const regions = await loadPublishedRegions();

  const itemListLd =
    regions.length > 0
      ? itemListJsonLd(
          regions.map((r) => ({
            name: regionIntro(r.slug, r.displayName).heading,
            url: `${siteInfo.url}/crafts/${r.slug}`,
          })),
        )
      : null;

  return (
    <main className="mx-auto max-w-[1080px] px-6 py-16 md:px-8 md:py-24">
      {itemListLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD from typed input via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListLd) }}
        />
      )}

      <header className="mb-12 max-w-[680px]">
        <p className="text-label text-stone mb-4 uppercase tracking-[2px]">Crafts by region</p>
        <h1 className="font-serif text-display text-ink mb-5 leading-[1.05] tracking-[-1.5px]">
          India, region by region.
        </h1>
        <p className="text-stone text-[18px] leading-relaxed">
          Every craft tradition belongs to a place. Browse by the maker's home state — each piece
          from a verified maker, priced clearly, shipped to your door.
        </p>
      </header>

      {regions.length === 0 ? (
        <div className="border-mist bg-paper rounded-card border p-8 text-center">
          <p className="text-body text-stone mb-5 leading-relaxed">
            Our first makers are onboarding now. In the meantime, browse the full catalogue by
            craft.
          </p>
          <Link
            href="/c"
            className="bg-ink text-paper hover:bg-ink-soft inline-flex items-center rounded-button px-5 py-2.5 text-body-sm font-medium transition-colors"
          >
            Browse all categories
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          {regions.map((r) => {
            const intro = regionIntro(r.slug, r.displayName);
            return (
              <li key={r.slug}>
                <Link
                  href={`/crafts/${r.slug}`}
                  className="border-mist hover:border-stone bg-paper rounded-card flex h-full flex-col gap-1.5 border p-5 transition-colors"
                >
                  <span className="font-serif text-h4 text-ink leading-snug">{r.displayName}</span>
                  <span className="text-caption text-stone">
                    {r.count} {r.count === 1 ? "piece" : "pieces"}
                  </span>
                  <span className="text-body-sm text-stone mt-1 leading-relaxed">
                    {intro.blurb}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <div className="border-mist text-body-sm text-stone mt-14 border-t pt-8">
        Looking for something specific?{" "}
        <Link href="/c" className="text-ink underline underline-offset-4 hover:text-madder">
          Browse by craft
        </Link>{" "}
        or read the{" "}
        <Link href="/guides" className="text-ink underline underline-offset-4 hover:text-madder">
          buyer's guides
        </Link>
        .
      </div>
    </main>
  );
}
