import Image from "next/image";
import Link from "next/link";
import type { RecognitionLogo } from "@/lib/db/schema";

/**
 * <RecognitionMarquee /> — the programmes, backers and tools behind haat, in
 * one continuously scrolling band.
 *
 * Every logo travels in a single strip rather than being split into a band
 * per relationship: three stacked bands read as three separate claims and
 * ate a screen of height for a section that should be a glance.
 *
 * The relationship is still stated — it rides with each logo as a small
 * caption ("Built with", "Part of") instead of as a band heading. That
 * matters: a strip of well-known marks with nothing qualifying them reads as
 * an endorsement from every company on it, and that is a claim worth not
 * making by accident. Per-logo captions keep one strip AND keep it true.
 *
 * Mechanics: the list renders twice and the track translates -50%, so the
 * second copy lands exactly where the first began and the loop has no seam.
 * Duration scales with logo count, so adding one slows the band rather than
 * making everything whip past. Hover and keyboard focus pause it — the only
 * way to actually read a mark that's mid-travel.
 *
 * Server component: pure CSS animation, no client JS.
 */

const GROUP_LABEL: Record<RecognitionLogo["group"], string> = {
  backed_by: "Backed by",
  part_of: "Part of",
  built_with: "Built with",
  featured_in: "Featured in",
};

/** Strongest claim leads the strip. */
const GROUP_ORDER: Record<RecognitionLogo["group"], number> = {
  backed_by: 0,
  part_of: 1,
  featured_in: 2,
  built_with: 3,
};

export function RecognitionMarquee({ logos }: { logos: RecognitionLogo[] }) {
  if (logos.length === 0) return null;

  // Group order first, then the admin's own ordering within each group —
  // so the strip reads backers → programmes → press → tooling without the
  // admin having to hand-number across the whole list.
  const ordered = [...logos].sort(
    (a, b) => GROUP_ORDER[a.group] - GROUP_ORDER[b.group] || a.position - b.position,
  );

  // ~4.2s of travel per logo keeps any one readable regardless of count.
  const durationSeconds = Math.max(24, ordered.length * 4.2);

  return (
    <section
      aria-label="Recognition and partners"
      className="border-mist bg-bone-d/30 border-y py-10 md:py-12"
    >
      <div className="mx-auto max-w-[1280px] px-6 md:px-8">
        <p className="text-label text-stone mb-7 text-center uppercase tracking-[2px]">
          The company we keep
        </p>
      </div>

      {/* The mask fades both ends so logos enter and leave rather than being
          guillotined at the viewport edge. */}
      <div className="group relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)]">
        <ul
          className="flex w-max items-start gap-10 will-change-transform group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused] motion-reduce:w-full motion-reduce:animate-none motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-8 md:gap-14"
          style={{ animation: `marquee-scroll ${durationSeconds}s linear infinite` }}
        >
          {ordered.map((logo) => (
            <LogoItem key={logo.id} logo={logo} />
          ))}
          {/* Second copy is what makes the -50% translate seamless. Hidden
              from assistive tech, and from the reduced-motion layout where
              the first copy alone is the whole static row. */}
          {ordered.map((logo) => (
            <LogoItem key={`dup-${logo.id}`} logo={logo} duplicate />
          ))}
        </ul>
      </div>
    </section>
  );
}

function LogoItem({ logo, duplicate = false }: { logo: RecognitionLogo; duplicate?: boolean }) {
  const image = (
    <Image
      src={logo.logoUrl}
      alt={duplicate ? "" : logo.name}
      width={180}
      height={48}
      // Grayscale at rest stops a dozen unrelated brand palettes turning the
      // band into a colour riot on the bone canvas; colour returns on hover,
      // when someone is actually looking at that mark.
      className="h-7 w-auto max-w-[140px] object-contain opacity-60 grayscale transition-[filter,opacity] duration-300 ease-[var(--ease-signature)] group-hover:opacity-75 md:h-8"
    />
  );

  return (
    <li
      className={duplicate ? "shrink-0 motion-reduce:hidden" : "shrink-0"}
      aria-hidden={duplicate || undefined}
    >
      <div className="flex flex-col items-center gap-2">
        {logo.href && !duplicate ? (
          <Link
            href={logo.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            aria-label={`${GROUP_LABEL[logo.group]} ${logo.name}`}
            className="[&:hover_img]:opacity-100 [&:hover_img]:grayscale-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-madder"
          >
            {image}
          </Link>
        ) : (
          image
        )}
        {/* The claim travels with the mark, not as a heading over a band. */}
        <span className="text-stone/70 text-[10px] uppercase tracking-[1.5px] leading-none">
          {GROUP_LABEL[logo.group]}
        </span>
      </div>
    </li>
  );
}
