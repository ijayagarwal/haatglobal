import Link from "next/link";

/**
 * Three category portals — Design System v2 §09 B-01 section 2.
 *
 * "Made in India, made for the world." Each portal is a tall (4:5) editorial
 * image with a serif headline beneath. No price, no CTA — the image is the
 * link. Image slots use a tinted placeholder until category photography lands;
 * `image` (when provided) becomes the background.
 */

const PORTALS = [
  {
    slug: "handwoven-textiles",
    title: "Handwoven Textiles",
    note: "Silks of Banaras, cottons of Bhagalpur.",
    tint: "var(--color-indigo-l)",
  },
  {
    slug: "heritage-home",
    title: "Heritage Home",
    note: "Blue pottery, brass, block-print.",
    tint: "var(--color-clay-l)",
  },
  {
    slug: "spice-flavour",
    title: "Spice & Flavour",
    note: "Single-origin spice, slow-pressed oils.",
    tint: "var(--color-sage-l)",
  },
] as const;

export function CategoryPortals() {
  return (
    <section className="mx-auto max-w-[1280px] px-6 py-24 md:px-8">
      <h2 className="font-serif text-h2 mb-2">Made in India, made for the world.</h2>
      <p className="text-body text-stone mb-10 max-w-xl">
        Start with a craft. Every piece is verifiably Indian, sent with shipping and duties already
        in the price.
      </p>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {PORTALS.map((p) => (
          <Link key={p.slug} href={`/c/${p.slug}`} className="group block">
            <div
              className="rounded-card border-mist relative mb-4 aspect-[4/5] overflow-hidden border"
              style={{ backgroundColor: p.tint }}
            >
              <span className="text-stone/60 absolute inset-0 flex items-center justify-center text-caption">
                {/* editorial photograph */}
              </span>
            </div>
            <h3 className="font-serif text-h3 group-hover:text-madder transition-colors">
              {p.title}
            </h3>
            <p className="text-body-sm text-stone mt-1">{p.note}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
