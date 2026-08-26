import type { Metadata } from "next";
import Link from "next/link";
import {
  articlesInCategory,
  HELP_ARTICLES,
  HELP_CATEGORIES,
  type HelpArticle,
  type HelpCategory,
  searchArticles,
} from "@/lib/help/articles";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/help` },
  title: "Help",
  description: `Find answers, then reach the team if you still need one — ${siteInfo.brandName}.`,
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /help — Plan P5.C081-082.
 *
 * 20 seed articles indexed by category + a search box at the top.
 * "Still need a person?" CTA at the bottom routes to /help/contact
 * (the AI deflection + ticket form lives there).
 */
export default async function HelpPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q : "";
  const categoryParam = typeof raw.category === "string" ? raw.category : "";
  const selectedCategory = HELP_CATEGORIES.find((c) => c.key === categoryParam)?.key ?? null;

  let results: HelpArticle[] = HELP_ARTICLES;
  if (q.length > 0) {
    results = searchArticles(q);
  } else if (selectedCategory) {
    results = articlesInCategory(selectedCategory);
  }

  return (
    <main className="mx-auto max-w-[920px] px-6 py-16 md:px-8 md:py-20">
      <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Help</p>
      <h1 className="font-serif text-display text-ink mb-4 leading-[1.05] tracking-[-1.5px]">
        How can we help?
      </h1>
      <p className="text-stone text-body max-w-prose mb-10">
        Search the library or browse by category. If you can't find what you need, the contact form
        below opens a ticket with our team.
      </p>

      <form method="get" action="/help" className="mb-8">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search the help library…"
          aria-label="Search help articles"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-4 py-3 outline-none"
        />
      </form>

      <nav className="border-mist mb-8 flex flex-wrap gap-2 border-b pb-6" aria-label="Categories">
        <CategoryChip label="All" href="/help" active={!selectedCategory && q.length === 0} />
        {HELP_CATEGORIES.map((cat) => (
          <CategoryChip
            key={cat.key}
            label={cat.label}
            href={`/help?category=${cat.key}`}
            active={selectedCategory === cat.key}
          />
        ))}
      </nav>

      {results.length === 0 ? (
        <div className="border-mist bg-paper rounded-card border p-8 text-center">
          <p className="font-serif text-h4 mb-2">Nothing matches.</p>
          <p className="text-body-sm text-stone">
            Try a different word — or open a ticket and we'll write back.
          </p>
          <Link
            href={`/help/contact${q ? `?q=${encodeURIComponent(q)}` : ""}`}
            className="text-body-sm text-ink mt-4 inline-block underline-offset-4 hover:underline"
          >
            Contact support →
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {results.map((article) => (
            <li key={article.slug}>
              <Link
                href={`/help/${article.slug}`}
                className="border-mist bg-paper hover:border-ink/40 block rounded-card border p-5 transition-colors"
              >
                <p className="text-label text-stone uppercase tracking-[1.5px]">
                  {labelOf(article.category)}
                </p>
                <p className="font-serif text-h4 mt-1">{article.title}</p>
                <p className="text-body-sm text-stone mt-1">{article.summary}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="border-mist mt-12 border-t pt-10">
        <h2 className="font-serif text-h3 mb-2">Still need a person?</h2>
        <p className="text-body text-stone mb-4 max-w-prose">
          Our team reads every ticket and replies within a business day. AI checks your question
          against the library first so you get a fast answer when one's already written.
        </p>
        <Link
          href="/help/contact"
          className="bg-ink text-paper hover:bg-ink/90 inline-flex items-center justify-center rounded-card px-6 py-3 text-body-sm font-medium transition-colors"
        >
          Open a ticket
        </Link>
      </div>
    </main>
  );
}

function CategoryChip({ label, href, active }: { label: string; href: string; active: boolean }) {
  return (
    <Link
      href={href}
      className={`text-body-sm rounded-full border px-3 py-1.5 transition-colors ${
        active ? "bg-ink text-paper border-ink" : "border-mist bg-paper text-ink hover:border-ink"
      }`}
    >
      {label}
    </Link>
  );
}

function labelOf(c: HelpCategory): string {
  return HELP_CATEGORIES.find((x) => x.key === c)?.label ?? c;
}
