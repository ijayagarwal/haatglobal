import Link from "next/link";
import { Button } from "@/components/ui/Button";

/**
 * Home hero — Design System v2 §09 B-01.
 *
 * Editorial, photography-led. Until real campaign photography is in place the
 * hero is typography-forward on a bone-darker canvas with an image slot ready
 * to drop in (the `imageSrc` prop becomes a full-bleed background). A single
 * ink CTA, no carousel, no urgency.
 */
export function Hero({
  eyebrow = "This week's collection",
  title,
  subtitle,
  ctaLabel,
  ctaHref,
  imageSrc,
}: {
  eyebrow?: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  imageSrc?: string;
}) {
  return (
    <section
      className="relative flex min-h-[70vh] items-end overflow-hidden"
      style={
        imageSrc
          ? {
              backgroundImage: `linear-gradient(to top, rgba(20,17,12,0.55), rgba(20,17,12,0.05)), url(${imageSrc})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : { backgroundColor: "var(--color-bone-d)" }
      }
    >
      <div className="mx-auto w-full max-w-[1280px] px-6 py-16 md:px-8 md:py-24">
        <p className={`text-label mb-4 uppercase ${imageSrc ? "text-paper/80" : "text-stone"}`}>
          {eyebrow}
        </p>
        <h1
          className={`font-serif text-hero max-w-3xl leading-[0.95] tracking-[-3px] ${
            imageSrc ? "text-paper" : "text-ink"
          }`}
        >
          {title}
        </h1>
        <p
          className={`mt-6 max-w-xl font-serif text-[20px] italic ${
            imageSrc ? "text-paper/90" : "text-stone"
          }`}
        >
          {subtitle}
        </p>
        <div className="mt-8">
          <Button asChild size="lg">
            <Link href={ctaHref}>{ctaLabel}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
