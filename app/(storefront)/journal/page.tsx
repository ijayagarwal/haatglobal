import type { Metadata } from "next";
import Link from "next/link";
import { NewsletterForm } from "@/components/shared/NewsletterForm";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/journal` },
  title: "The haat journal",
  description:
    "Editorial dispatches from the makers behind haat — new pieces, craft origin stories, and the seasonal edit.",
};

/**
 * /journal — landing for the bi-weekly editorial newsletter. Long-form
 * archive (individual posts at /journal/[slug]) lands when the
 * editorial team has written three or four pieces; for now this is the
 * subscription surface + an honest "what to expect" frame.
 */
export default function JournalPage() {
  return (
    <main className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-24">
      <p className="text-label text-stone mb-4 uppercase tracking-[2px]">
        The {siteInfo.brandName} journal
      </p>
      <h1 className="font-serif text-display text-ink mb-6 leading-[1.05] tracking-[-1.5px]">
        Slow dispatches from the makers.
      </h1>
      <p className="text-stone font-serif italic text-[18px] md:text-[20px] leading-relaxed mb-12 max-w-[560px]">
        One editorial email every other Sunday. New makers, new pieces, the story behind each. No
        promotions.
      </p>

      <div className="border-mist bg-bone-d rounded-card border px-6 py-8 md:px-8 md:py-10 mb-14">
        <h2 className="font-serif text-h3 text-ink mb-3 leading-tight">Subscribe</h2>
        <p className="text-body text-stone mb-5 leading-relaxed">
          Sundays at 8am local time, every other week. Unsubscribe is one click in every email.
        </p>
        <NewsletterForm />
      </div>

      <section className="mb-12">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">What lands in your inbox</h2>
        <ul className="text-body text-stone flex flex-col gap-3 leading-relaxed">
          <li>
            <span className="text-ink">A maker, named.</span> One artisan or workshop, with the
            craft they make and the region they make it in.
          </li>
          <li>
            <span className="text-ink">Three new pieces.</span> Hand-picked from the past two weeks,
            with links to the listing and to the maker's story.
          </li>
          <li>
            <span className="text-ink">One thing to read.</span> A short essay on a craft, a region,
            or the GI Tag system — written by us or syndicated with permission.
          </li>
          <li>
            <span className="text-ink">A seasonal note.</span> What's in the haat right now —
            harvest spice, festival textiles, the wedding edit.
          </li>
        </ul>
      </section>

      <section className="mb-12">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">When the archive lands</h2>
        <p className="text-body text-stone leading-relaxed">
          Past issues will live here once we've published four or five — the kind of thing that
          rewards reading, not scrolling. Until then, subscribe and you'll be in on the dispatches
          as they go out.
        </p>
      </section>

      <div className="border-mist mt-16 border-t pt-12">
        <p className="text-body-sm text-stone">
          Prefer the source?{" "}
          <Link href="/stories" className="text-ink underline underline-offset-4 hover:text-madder">
            Read the artisan stories directly
          </Link>{" "}
          or{" "}
          <Link
            href="/collections"
            className="text-ink underline underline-offset-4 hover:text-madder"
          >
            browse the curated collections
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
