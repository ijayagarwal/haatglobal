import { inArray } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { FoundingApplicationForm } from "@/components/founding/FoundingApplicationForm";
import { LIVE_CATEGORY_SLUGS } from "@/lib/categories/live";
import { db } from "@/lib/db/client";
import { categories } from "@/lib/db/schema";
import {
  BARRIERS,
  COHORT_SIZE,
  CRITERIA,
  DIVISION,
  PROCESS,
  PROFILES,
  QUESTIONS,
} from "@/lib/founding/content";
import { breadcrumbJsonLd, faqJsonLd } from "@/lib/seo/json-ld";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  title: "The First Hundred",
  description:
    "haat is selecting 100 Indian makers to take global. Artisans, workshops, D2C brands and exporters. You make the work; we handle export paperwork, customs, currency and returns. Applications open.",
  alternates: { canonical: `${siteInfo.url}/first-hundred` },
  openGraph: {
    title: "The First Hundred — haat",
    description:
      "One hundred Indian makers. Seventy-five countries. You make the work; we clear the wall.",
    url: `${siteInfo.url}/first-hundred`,
    type: "website",
  },
};

/**
 * /first-hundred — the founding-cohort recruitment page.
 *
 * The single hardest thing about this page is that its audience mostly does
 * not believe exporting is available to them. So the structure argues in that
 * order: name the wall they already know is there, show who climbs which part
 * of it, then prove the bar is about the work rather than the size of the
 * operation, and only then ask for fifteen minutes.
 *
 * Scarcity is stated as a fact and never dressed as pressure. There is no
 * countdown and no seats-remaining number, per the brand's standing rule
 * against urgency tactics — a maker deciding whether to change how their
 * business works should decide well, not quickly.
 */
export default async function FirstHundredPage() {
  // Offer the live taxonomy rather than a hardcoded list, so the form's craft
  // options track what haat can actually sell today.
  const rows = await db
    .select({ slug: categories.slug, name: categories.nameEn })
    .from(categories)
    .where(inArray(categories.slug, [...LIVE_CATEGORY_SLUGS]))
    .orderBy(categories.nameEn);

  const categoryOptions =
    rows.length > 0
      ? rows
      : // A fresh database with no taxonomy seeded must still render a usable
        // form rather than an empty select.
        LIVE_CATEGORY_SLUGS.map((slug) => ({ slug, name: slug.replace(/-/g, " ") }));

  const faqLd = faqJsonLd(QUESTIONS.map((q) => ({ question: q.q, answer: q.a })));
  const breadcrumbLd = breadcrumbJsonLd([
    { name: "Home", url: siteInfo.url },
    { name: "The First Hundred", url: `${siteInfo.url}/first-hundred` },
  ]);

  return (
    <main>
      {faqLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: typed payload via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }}
        />
      )}
      {breadcrumbLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: typed payload via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
        />
      )}

      {/* ---------------------------------------------------------------
          Hero — ink field. The one place on the site that goes dark, which
          is what makes the programme read as a distinct thing rather than
          another marketing page.
      --------------------------------------------------------------- */}
      <section className="bg-ink text-bone relative overflow-hidden">
        <div className="mx-auto max-w-[1080px] px-6 py-20 md:px-8 md:py-36">
          <p className="text-label text-bone/60 mb-6 uppercase tracking-[3px]">
            Applications open · Cohort of {COHORT_SIZE}
          </p>
          <h1 className="font-serif text-[44px] leading-[1.02] tracking-[-1.5px] md:text-[92px] md:leading-[0.94] md:tracking-[-3px]">
            One hundred makers.
            <br />
            <span className="text-bone/55">Seventy-five countries.</span>
          </h1>
          <p className="text-body-lg text-bone/80 mt-8 max-w-xl leading-relaxed md:mt-10">
            haat is choosing a first hundred Indian makers to take global — artisans, family
            workshops, D2C brands, exporters. You make the work. We clear everything between it and
            a buyer eight thousand kilometres away.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-6">
            <a
              href="#apply"
              className="bg-bone text-ink hover:bg-paper inline-flex h-14 items-center rounded-card px-8 text-[16px] font-medium transition-colors"
            >
              Apply to the first hundred
            </a>
            <span className="text-body-sm text-bone/50">Fifteen minutes · No account · No fee</span>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------
          The wall
      --------------------------------------------------------------- */}
      <section className="bg-bone">
        <div className="mx-auto max-w-[1080px] px-6 py-20 md:px-8 md:py-28">
          <div className="max-w-2xl">
            <h2 className="font-serif text-h1 text-ink leading-[1.1] tracking-[-1px]">
              India makes some of the finest work on earth. Almost none of it leaves.
            </h2>
            <p className="text-body-lg text-stone mt-6 leading-relaxed">
              Not because the work isn't good enough. Because between a workshop in Bhuj and a
              living room in Berlin sits a wall that has nothing to do with craft.
            </p>
          </div>

          <div className="mt-14 grid grid-cols-1 gap-x-10 gap-y-10 md:grid-cols-3">
            {BARRIERS.map((b) => (
              <div key={b.label}>
                <h3 className="font-serif text-h3 text-ink border-madder mb-3 border-t-2 pt-4">
                  {b.label}
                </h3>
                <p className="text-body text-stone leading-relaxed">{b.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------
          The division of labour
      --------------------------------------------------------------- */}
      <section className="bg-bone-d">
        <div className="mx-auto max-w-[1080px] px-6 py-20 md:px-8 md:py-28">
          <h2 className="font-serif text-h1 text-ink mb-3 leading-[1.1] tracking-[-1px]">
            You climb none of it.
          </h2>
          <p className="text-body-lg text-stone mb-14 max-w-xl leading-relaxed">
            The split is deliberately lopsided. That's the offer.
          </p>

          <div className="grid grid-cols-1 gap-10 md:grid-cols-2 md:gap-16">
            <div>
              <p className="text-label text-stone mb-5 uppercase tracking-[2px]">You</p>
              <ul className="flex flex-col gap-4">
                {DIVISION.maker.map((item) => (
                  <li key={item} className="text-body text-ink flex gap-3 leading-relaxed">
                    <span aria-hidden className="text-mist mt-0.5 shrink-0 select-none">
                      —
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-mist md:border-s md:ps-16">
              <p className="text-label text-stone mb-5 uppercase tracking-[2px]">haat</p>
              <ul className="flex flex-col gap-4">
                {DIVISION.haat.map((item) => (
                  <li key={item} className="text-body text-ink flex gap-3 leading-relaxed">
                    <span aria-hidden className="text-madder mt-0.5 shrink-0 select-none">
                      —
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------
          Who we're looking for
      --------------------------------------------------------------- */}
      <section className="bg-bone">
        <div className="mx-auto max-w-[1080px] px-6 py-20 md:px-8 md:py-28">
          <h2 className="font-serif text-h1 text-ink mb-3 leading-[1.1] tracking-[-1px]">
            Four kinds of maker. One bar.
          </h2>
          <p className="text-body-lg text-stone mb-14 max-w-xl leading-relaxed">
            The cohort is deliberately mixed. What a hundred-year-old block-printing family and a
            three-year-old D2C brand have in common is the only thing being judged.
          </p>

          <div className="grid grid-cols-1 gap-px sm:grid-cols-2">
            {PROFILES.map((p) => (
              <article key={p.title} className="bg-bone-d/60 p-7 md:p-9">
                <h3 className="font-serif text-h3 text-ink mb-3">{p.title}</h3>
                <p className="text-body text-stone leading-relaxed">{p.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------
          The bar
      --------------------------------------------------------------- */}
      <section className="bg-ink text-bone">
        <div className="mx-auto max-w-[1080px] px-6 py-20 md:px-8 md:py-28">
          <h2 className="font-serif text-h1 mb-14 leading-[1.1] tracking-[-1px]">
            What we're actually looking at.
          </h2>
          <div className="grid grid-cols-1 gap-x-14 gap-y-12 md:grid-cols-2">
            {CRITERIA.map((c, i) => (
              <div key={c.title}>
                <p className="font-serif text-bone/35 mb-3 text-[36px] leading-none">
                  {String(i + 1).padStart(2, "0")}
                </p>
                <h3 className="font-serif text-h3 mb-3">{c.title}</h3>
                <p className="text-body text-bone/70 leading-relaxed">{c.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------
          Process
      --------------------------------------------------------------- */}
      <section className="bg-bone">
        <div className="mx-auto max-w-[1080px] px-6 py-20 md:px-8 md:py-28">
          <h2 className="font-serif text-h1 text-ink mb-14 leading-[1.1] tracking-[-1px]">
            What happens after you press send.
          </h2>
          <ol className="flex flex-col">
            {PROCESS.map((s) => (
              <li
                key={s.step}
                className="border-mist grid grid-cols-1 gap-3 border-t py-7 md:grid-cols-[80px_260px_1fr] md:gap-8 md:py-9"
              >
                <span className="text-label text-stone uppercase tracking-[2px]">{s.step}</span>
                <h3 className="font-serif text-h3 text-ink">{s.title}</h3>
                <p className="text-body text-stone max-w-prose leading-relaxed">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------------------------------------------------------------
          Application
      --------------------------------------------------------------- */}
      <section id="apply" className="bg-bone-d scroll-mt-8">
        <div className="mx-auto max-w-[1080px] px-6 py-20 md:px-8 md:py-28">
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-20">
            <div className="lg:sticky lg:top-12 lg:self-start">
              <p className="text-label text-stone mb-4 uppercase tracking-[2px]">Apply</p>
              <h2 className="font-serif text-h1 text-ink mb-5 leading-[1.1] tracking-[-1px]">
                Tell us what you make.
              </h2>
              <p className="text-body text-stone leading-relaxed">
                No account, nothing to upload, and no fee at any point. If you don't have GST, an
                IEC, a website, or a word of English — say so. None of it counts against you.
              </p>
              <p className="text-body-sm text-stone mt-6 leading-relaxed">
                Already know you want to sell on haat and don't need the cohort?{" "}
                <Link href="/sell" className="text-ink underline underline-offset-4">
                  Start a shop directly
                </Link>
                .
              </p>
            </div>

            <div className="bg-paper border-mist rounded-card border p-6 md:p-10">
              <FoundingApplicationForm categories={categoryOptions} />
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------
          Questions
      --------------------------------------------------------------- */}
      <section className="bg-bone">
        <div className="mx-auto max-w-[720px] px-6 py-20 md:px-8 md:py-28">
          <h2 className="font-serif text-h1 text-ink mb-12 leading-[1.1] tracking-[-1px]">
            Straight answers.
          </h2>
          <dl className="flex flex-col">
            {QUESTIONS.map((item) => (
              <div key={item.q} className="border-mist border-t py-7">
                <dt className="font-serif text-h3 text-ink mb-3">{item.q}</dt>
                <dd className="text-body text-stone leading-relaxed">{item.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </main>
  );
}
