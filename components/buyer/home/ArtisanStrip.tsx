import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";

/**
 * "This week, in their own words." — Design System v2 §09 B-01 section 3.
 *
 * A horizontal scroll-snap row of artisan story cards (face, name, one-line
 * quote → artisan page). Real seller stories arrive in Phase 5; until anchor
 * sellers are onboarded this renders a brand-voice empty state so the section
 * never looks broken.
 */
export function ArtisanStrip() {
  return (
    <section className="mx-auto max-w-[1280px] px-6 py-24 md:px-8">
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h2 className="font-serif text-h2">In their own words</h2>
          <p className="text-body text-stone mt-1">The makers behind the work.</p>
        </div>
        <Link
          href="/stories"
          className="text-body-sm text-ink hidden underline-offset-4 hover:underline md:inline"
        >
          All stories →
        </Link>
      </div>

      <div className="border-mist rounded-card border border-dashed">
        <EmptyState
          title="Stories are being written."
          description="As our first anchor artisans come online, their stories live here — the hands, the place, the patience behind each piece."
        />
      </div>
    </section>
  );
}
