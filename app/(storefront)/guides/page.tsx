import type { Metadata } from "next";
import Link from "next/link";
import { GUIDES, guidesByAudience } from "@/lib/guides/registry";
import type { Guide } from "@/lib/guides/types";
import { itemListJsonLd } from "@/lib/seo/json-ld";
import { siteInfo } from "@/lib/site-info";

const TITLE = "Guides: selling globally from India & buying Indian crafts";
const DESCRIPTION =
  "Practical guides for makers and buyers — exporting from India, international shipping and duties, GI tags, pricing, and the craft traditions behind every piece.";

export const metadata: Metadata = {
  title: "Guides",
  description: DESCRIPTION,
  alternates: {
    canonical: `${siteInfo.url}/guides`,
    types: {
      "application/rss+xml": [{ url: `${siteInfo.url}/guides/feed.xml`, title: "haat guides" }],
    },
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${siteInfo.url}/guides`,
    type: "website",
  },
};

/**
 * /guides — haat's content hub. Two tracks: makers exporting from India,
 * and buyers sourcing authentic Indian crafts. Each article answers a real
 * search query and points to the haat surface that acts on the answer.
 */
export default function GuidesIndexPage() {
  const sellerGuides = guidesByAudience("sellers");
  const buyerGuides = guidesByAudience("buyers");

  const itemListLd = itemListJsonLd(
    GUIDES.map((g) => ({ name: g.title, url: `${siteInfo.url}/guides/${g.slug}` })),
  );

  return (
    <main className="mx-auto max-w-[1080px] px-6 py-16 md:px-8 md:py-24">
      {itemListLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD from typed input via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListLd) }}
        />
      )}

      <header className="mb-14 max-w-[680px]">
        <p className="text-label text-stone mb-4 uppercase tracking-[2px]">Guides</p>
        <h1 className="font-serif text-display text-ink mb-5 leading-[1.05] tracking-[-1.5px]">
          Selling from India, buying from India — explained.
        </h1>
        <p className="text-stone text-[18px] leading-relaxed">
          Clear, practical answers for the two halves of {siteInfo.brandName}: makers taking their
          craft to the world, and buyers sourcing the genuine article. No jargon, no fluff.
        </p>
      </header>

      <GuideSection
        kicker="For makers & exporters"
        heading="Selling globally from India"
        guides={sellerGuides}
      />

      <GuideSection
        kicker="For buyers"
        heading="Buying authentic Indian crafts"
        guides={buyerGuides}
      />
    </main>
  );
}

function GuideSection({
  kicker,
  heading,
  guides,
}: {
  kicker: string;
  heading: string;
  guides: Guide[];
}) {
  return (
    <section className="mb-16">
      <div className="border-mist mb-6 border-b pb-3">
        <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">{kicker}</p>
        <h2 className="font-serif text-h2 text-ink leading-tight">{heading}</h2>
      </div>
      <ul className="grid gap-5 sm:grid-cols-2">
        {guides.map((g) => (
          <li key={g.slug}>
            <Link
              href={`/guides/${g.slug}`}
              className="border-mist hover:border-stone bg-paper rounded-card flex h-full flex-col gap-2 border p-5 transition-colors"
            >
              <span className="text-label text-stone uppercase tracking-[1.5px]">
                {g.category} · {g.readMinutes} min
              </span>
              <span className="font-serif text-h4 text-ink leading-snug">{g.title}</span>
              <span className="text-body-sm text-stone leading-relaxed">{g.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
