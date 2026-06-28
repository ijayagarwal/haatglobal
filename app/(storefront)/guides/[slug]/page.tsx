import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GuideContent, InlineText } from "@/components/guides/GuideContent";
import { stripInline } from "@/lib/guides/inline";
import { allGuideSlugs, getGuide, getRelatedGuides } from "@/lib/guides/registry";
import { formatDate } from "@/lib/i18n/format";
import { articleJsonLd, breadcrumbJsonLd, faqJsonLd } from "@/lib/seo/json-ld";
import { siteInfo } from "@/lib/site-info";

type Params = Promise<{ slug: string }>;

export function generateStaticParams() {
  return allGuideSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const guide = getGuide(slug);
  if (!guide) return { title: "Guide" };
  const canonical = `${siteInfo.url}/guides/${guide.slug}`;
  return {
    title: guide.title,
    description: guide.description,
    alternates: { canonical },
    openGraph: {
      title: guide.title,
      description: guide.description,
      url: canonical,
      type: "article",
    },
  };
}

/**
 * /guides/[slug] — a single guide. Statically generated for every slug in
 * the registry. Emits Article + (when present) FAQPage + BreadcrumbList
 * structured data, with a closing CTA into the relevant haat surface.
 */
export default async function GuidePage({ params }: { params: Params }) {
  const { slug } = await params;
  const guide = getGuide(slug);
  if (!guide) notFound();

  const canonical = `${siteInfo.url}/guides/${guide.slug}`;
  const related = getRelatedGuides(guide);

  const articleLd = articleJsonLd({
    headline: guide.title,
    description: guide.description,
    url: canonical,
    datePublished: guide.updatedAt,
    dateModified: guide.updatedAt,
  });
  const faqLd =
    guide.faqs && guide.faqs.length > 0
      ? faqJsonLd(guide.faqs.map((f) => ({ question: f.q, answer: stripInline(f.a) })))
      : null;
  const breadcrumbLd = breadcrumbJsonLd([
    { name: "Home", url: `${siteInfo.url}/` },
    { name: "Guides", url: `${siteInfo.url}/guides` },
    { name: guide.title, url: canonical },
  ]);

  return (
    <main className="mx-auto max-w-[720px] px-6 py-12 md:px-8 md:py-16">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD from typed input via lib/seo/json-ld
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleLd) }}
      />
      {faqLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD from typed input via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }}
        />
      )}
      {breadcrumbLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD from typed input via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
        />
      )}

      <nav aria-label="Breadcrumb" className="text-caption text-stone mb-6">
        <Link href="/guides" className="hover:text-ink underline-offset-4 hover:underline">
          Guides
        </Link>
        <span className="mx-1.5" aria-hidden>
          /
        </span>
        <span>{guide.category}</span>
      </nav>

      <article>
        <header className="mb-8">
          <p className="text-label text-stone mb-3 uppercase tracking-[1.5px]">
            {guide.category} · {guide.readMinutes} min read · Updated{" "}
            {formatDate(new Date(guide.updatedAt))}
          </p>
          <h1 className="font-serif text-display text-ink leading-[1.08] tracking-[-1px]">
            {guide.title}
          </h1>
          <p className="text-stone mt-5 font-serif text-[18px] italic leading-relaxed md:text-[20px]">
            <InlineText text={guide.intro} />
          </p>
        </header>

        <GuideContent blocks={guide.body} />

        {guide.faqs && guide.faqs.length > 0 && (
          <section className="mt-14">
            <h2 className="font-serif text-h2 text-ink mb-5 leading-tight">Frequently asked</h2>
            <dl className="flex flex-col gap-5">
              {guide.faqs.map((faq) => (
                <div key={faq.q} className="border-mist border-b pb-5 last:border-0 last:pb-0">
                  <dt className="text-body text-ink mb-1 font-medium">{faq.q}</dt>
                  <dd className="text-body-sm text-stone leading-relaxed">
                    <InlineText text={faq.a} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {guide.cta && (
          <aside className="border-ink bg-bone-d rounded-card mt-14 border p-6 md:p-8">
            <h2 className="font-serif text-h3 text-ink mb-2 leading-tight">{guide.cta.heading}</h2>
            <p className="text-body text-stone mb-5 leading-relaxed">{guide.cta.body}</p>
            <Link
              href={guide.cta.href}
              className="bg-ink text-paper hover:bg-ink-soft inline-flex items-center rounded-button px-5 py-2.5 text-body-sm font-medium transition-colors"
            >
              {guide.cta.label}
            </Link>
          </aside>
        )}

        {related.length > 0 && (
          <section className="border-mist mt-14 border-t pt-8">
            <h2 className="font-serif text-h4 text-ink mb-4">Keep reading</h2>
            <ul className="flex flex-col gap-3">
              {related.map((r) => (
                <li key={r.slug}>
                  <Link
                    href={`/guides/${r.slug}`}
                    className="text-ink underline-offset-4 hover:text-madder hover:underline"
                  >
                    {r.title}
                  </Link>
                  <span className="text-stone text-caption"> · {r.category}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </main>
  );
}
