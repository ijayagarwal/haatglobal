import type { Metadata } from "next";
import Link from "next/link";
import { CategoryVoteCard } from "@/components/requests/CategoryVoteCard";
import { SuggestionForm } from "@/components/requests/SuggestionForm";
import { loadRequestableCategories } from "@/lib/category-requests/queries";
import { siteInfo } from "@/lib/site-info";

const TITLE = "Tell us what to stock next";
const DESCRIPTION =
  "haat is starting small. Upvote the crafts you want us to carry next — spices, home goods, wellness, and more — or suggest something we haven't thought of.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${siteInfo.url}/requests` },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${siteInfo.url}/requests`,
    type: "website",
  },
};

/**
 * /requests — the demand hub. We launch with a few live categories and let
 * buyers vote for the rest, so the catalogue expands on real customer pull.
 * Votes + suggestions feed the admin demand dashboard.
 */
export default async function RequestsPage() {
  const categories = await loadRequestableCategories();

  return (
    <main className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-24">
      <header className="mb-10">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Help us decide</p>
        <h1 className="font-serif text-display text-ink mb-5 leading-[1.05] tracking-[-1.5px]">
          What should we stock next?
        </h1>
        <p className="text-stone text-[18px] leading-relaxed">
          We're starting with textiles, apparel, jewellery, and bags. Upvote the crafts you'd like
          to see next — we expand based on what you actually ask for.
        </p>
      </header>

      {categories.length > 0 && (
        <ul className="mb-14 flex flex-col gap-3">
          {categories.map((c) => (
            <li key={c.slug}>
              <CategoryVoteCard
                slug={c.slug}
                nameEn={c.nameEn}
                descriptionEn={c.descriptionEn}
                votes={c.votes}
                voted={c.voted}
              />
            </li>
          ))}
        </ul>
      )}

      <section className="border-mist border-t pt-10">
        <h2 className="font-serif text-h2 text-ink mb-2 leading-tight">
          Looking for something not here?
        </h2>
        <p className="text-body text-stone mb-5 max-w-prose leading-relaxed">
          Name the craft, the region, or the exact piece you're after. Optional — but the more
          specific, the better we can plan.
        </p>
        <SuggestionForm />
      </section>

      <p className="text-caption text-stone mt-12">
        <Link href="/c" className="underline-offset-4 hover:underline">
          ← Back to what's live now
        </Link>
      </p>
    </main>
  );
}
