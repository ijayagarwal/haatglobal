import data from "@/data/category-heroes.json";
import type { Category } from "@/lib/db/schema";

/**
 * <CategoryHero /> — Design System v2 §09 B-03 hero section.
 *
 * A full-bleed editorial hero per category — small uppercase kicker, big
 * Fraunces headline, a paragraph of body, and a tinted block where the
 * hero photograph will land once category photography is shot. No CTA;
 * the grid below is the action.
 *
 * Copy comes from `data/category-heroes.json` keyed by slug. If a slug
 * isn't in the file (a new category seeded without editorial copy), we
 * fall back to the DB row's `nameEn` + `descriptionEn` and a neutral
 * mist tint. The category surface still ships honestly either way.
 */

type HeroCopy = {
  kicker: string;
  headline: string;
  body: string;
  tint: string;
};

const HEROES = (data as { heroes: Record<string, HeroCopy> }).heroes;

export function CategoryHero({ category }: { category: Category }) {
  const editorial = HEROES[category.slug];
  const kicker = editorial?.kicker ?? "Made in India";
  const headline = editorial?.headline ?? category.nameEn;
  const body =
    editorial?.body ??
    category.descriptionEn ??
    "Every piece on this page is made in India, by hand, by the people who put their name on the work.";
  const tint = editorial?.tint ?? "var(--color-mist)";

  return (
    <header className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-end md:gap-12">
      <div>
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">{kicker}</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px] mb-5">
          {headline}
        </h1>
        <p className="text-body text-ink/80 max-w-prose leading-relaxed">{body}</p>
      </div>

      <div
        className="rounded-card border-mist relative aspect-[4/5] overflow-hidden border md:aspect-[5/4]"
        style={{ backgroundColor: tint }}
        aria-hidden="true"
      >
        <span className="text-stone/60 absolute inset-0 flex items-center justify-center text-caption">
          {/* editorial photograph */}
        </span>
      </div>
    </header>
  );
}
