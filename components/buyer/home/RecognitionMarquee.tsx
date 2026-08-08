import Image from "next/image";
import Link from "next/link";
import type { RecognitionLogo } from "@/lib/db/schema";

/**
 * <RecognitionMarquee /> — the programmes, backers and tools behind haat,
 * scrolling as one continuous band.
 *
 * Logos are grouped by the NATURE of the relationship rather than pooled into
 * one anonymous wall. A row of famous marks with no label reads as "all of
 * these endorse us", which is a claim we shouldn't make by omission; "Built
 * with" and "Backed by" are different statements and the strip says which.
 *
 * Mechanics: the track renders the list twice and translates -50%, so the
 * second copy arrives exactly where the first started and the loop is
 * seamless. Duration scales with the number of logos so adding one slows the
 * band rather than speeding everything up. Hover pauses it, which is the only
 * way to actually read a mark that's mid-travel.
 *
 * Server component — pure CSS animation, no client JS.
 */

const GROUP_LABEL: Record<RecognitionLogo["group"], string> = {
  backed_by: "Backed by",
  part_of: "Part of",
  built_with: "Built with",
  featured_in: "Featured in",
};

/** Order the bands appear in — strongest claim first. */
const GROUP_ORDER: RecognitionLogo["group"][] = [
  "backed_by",
  "part_of",
  "featured_in",
  "built_with",
];

export function RecognitionMarquee({ logos }: { logos: RecognitionLogo[] }) {
  if (logos.length === 0) return null;

  const byGroup = GROUP_ORDER.map((group) => ({
    group,
    items: logos.filter((l) => l.group === group),
  })).filter((g) => g.items.length > 0);

  if (byGroup.length === 0) return null;

  return (
    <section
      aria-label="Recognition and partners"
      className="border-mist bg-bone-d/30 border-y py-10 md:py-14"
    >
      <div className="mx-auto max-w-[1280px] px-6 md:px-8">
        <p className="text-label text-stone mb-8 text-center uppercase tracking-[2px]">
          The company we keep
        </p>
      </div>

      <div className="flex flex-col gap-8">
        {byGroup.map(({ group, items }) => (
          <div key={group}>
            <p className="text-caption text-stone/70 mb-3 text-center uppercase tracking-[1.5px]">
              {GROUP_LABEL[group]}
            </p>
            <MarqueeBand items={items} />
          </div>
        ))}
      </div>
    </section>
  );
}

function MarqueeBand({ items }: { items: RecognitionLogo[] }) {
  // ~4.5s per logo keeps the band readable regardless of how many there are.
  const durationSeconds = Math.max(18, items.length * 4.5);

  return (
    // The mask fades both ends so logos enter and leave rather than being
    // guillotined at the viewport edge.
    // No tabIndex on the wrapper: an artificial tabstop on a decorative band
    // just adds a stop that announces nothing. The logo links inside are
    // already focusable, and focus-within pauses the scroll when a keyboard
    // user reaches one — which is the moment it actually needs to hold still.
    // The group's relationship label is the heading rendered above this.
    <div className="group relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
      <ul
        className="flex w-max items-center gap-12 will-change-transform group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused] motion-reduce:w-full motion-reduce:animate-none motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-8"
        style={{
          animation: `marquee-scroll ${durationSeconds}s linear infinite`,
        }}
      >
        {items.map((logo) => (
          <LogoItem key={logo.id} logo={logo} />
        ))}
        {/* Second copy makes the -50% translate seamless. Hidden from
            assistive tech and from the reduced-motion layout, where the
            first copy alone is the whole (static) row. */}
        {items.map((logo) => (
          <LogoItem key={`dup-${logo.id}`} logo={logo} duplicate />
        ))}
      </ul>
    </div>
  );
}

function LogoItem({ logo, duplicate = false }: { logo: RecognitionLogo; duplicate?: boolean }) {
  const image = (
    <Image
      src={logo.logoUrl}
      alt={duplicate ? "" : logo.name}
      width={160}
      height={44}
      // Grayscale at rest keeps a dozen different brand palettes from turning
      // the band into a colour riot against the bone canvas; colour returns on
      // hover so the mark is still recognisable when someone looks at it.
      className="h-8 w-auto object-contain opacity-60 grayscale transition-[filter,opacity] duration-300 ease-[var(--ease-signature)] hover:opacity-100 hover:grayscale-0 md:h-9"
    />
  );

  return (
    <li
      className={duplicate ? "shrink-0 motion-reduce:hidden" : "shrink-0"}
      aria-hidden={duplicate || undefined}
    >
      {logo.href && !duplicate ? (
        <Link
          href={logo.href}
          target="_blank"
          rel="noopener noreferrer nofollow"
          aria-label={logo.name}
        >
          {image}
        </Link>
      ) : (
        image
      )}
    </li>
  );
}
