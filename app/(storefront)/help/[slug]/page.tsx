import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  findArticleBySlug,
  HELP_CATEGORIES,
  HELP_CORPUS_REVIEWED,
  type HelpCategory,
} from "@/lib/help/articles";
import { articleJsonLd, breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { siteInfo } from "@/lib/site-info";

type Params = Promise<{ slug: string }>;

/**
 * /help/[slug] — Plan P5.C081.
 *
 * Renders one article from the corpus. Body is plain text with
 * paragraphs separated by blank lines; we split + render as a
 * stack of <p> tags (no markdown parser dependency).
 */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const article = findArticleBySlug(slug);
  if (!article) return { title: "Help article" };
  const canonical = `${siteInfo.url}/help/${article.slug}`;
  return {
    title: article.title,
    description: article.summary,
    alternates: { canonical },
    openGraph: {
      title: article.title,
      description: article.summary,
      url: canonical,
      type: "article",
    },
  };
}

export default async function HelpArticlePage({ params }: { params: Params }) {
  const { slug } = await params;
  const article = findArticleBySlug(slug);
  if (!article) notFound();

  // These pages are already the ideal answer shape — the H1 IS the question
  // and the first paragraph IS the answer — they just had no schema and were
  // absent from the sitemap, so nothing could find them.
  //
  // Deliberately Article, not FAQPage. Google retired the FAQ rich result in
  // 2026, and a single-question FAQPage was always a stretch of the type;
  // Article describes what this page actually is and still gives retrieval
  // engines a dated, attributable answer to quote.
  const articleLd = articleJsonLd({
    headline: article.title,
    description: article.summary,
    url: `${siteInfo.url}/help/${article.slug}`,
    datePublished: HELP_CORPUS_REVIEWED,
    dateModified: HELP_CORPUS_REVIEWED,
  });
  const breadcrumbLd = breadcrumbJsonLd([
    { name: "Home", url: siteInfo.url },
    { name: "Help", url: `${siteInfo.url}/help` },
    { name: article.title, url: `${siteInfo.url}/help/${article.slug}` },
  ]);

  const paragraphs = article.body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  return (
    <main className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-20">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: typed payload via lib/seo/json-ld
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleLd) }}
      />
      {breadcrumbLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: typed payload via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
        />
      )}
      <Link
        href={`/help?category=${article.category}`}
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← {labelOf(article.category)}
      </Link>

      <header className="border-mist mb-8 border-b pb-8">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">
          {labelOf(article.category)}
        </p>
        <h1 className="font-serif text-h1 text-ink leading-tight tracking-[-0.5px]">
          {article.title}
        </h1>
        <p className="text-body text-stone mt-3">{article.summary}</p>
      </header>

      <div className="flex flex-col gap-4">
        {paragraphs.map((para) => (
          <p
            key={`${article.slug}-${para.slice(0, 24)}`}
            className="text-body text-ink leading-relaxed whitespace-pre-line"
          >
            {para}
          </p>
        ))}
      </div>

      <div className="border-mist mt-12 border-t pt-10">
        <p className="text-body-sm text-stone mb-4">Didn't answer your question?</p>
        <Link
          href="/help/contact"
          className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper inline-flex items-center justify-center rounded-card border px-4 py-2 font-medium transition-colors"
        >
          Open a ticket
        </Link>
      </div>
    </main>
  );
}

function labelOf(c: HelpCategory): string {
  return HELP_CATEGORIES.find((x) => x.key === c)?.label ?? c;
}
