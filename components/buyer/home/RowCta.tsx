import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";

/**
 * <RowCta /> — the full-width call-to-action that closes a homepage row on
 * mobile ("Browse everything", "Browse all categories").
 *
 * These previously carried `transition-colors` and nothing else. On a phone
 * there is no hover, so that transition never fired: the button was visually
 * inert on the one surface where it's the only exit from the row. Touch needs
 * *press* feedback, not hover feedback.
 *
 * What moves, and why each part earns its place:
 *   • fill + scale on :active — the press itself. The button dips slightly
 *     and inverts to ink, so the tap is acknowledged before navigation
 *     starts. This is the piece that was missing.
 *   • arrow nudge — direction. Signals "this takes you somewhere" rather
 *     than "this toggles something".
 *   • touch-manipulation — drops the ~300ms tap delay so the press state
 *     appears immediately instead of a beat later.
 *
 * No JS: `:active` and `group-active` do the work, so this stays a server
 * component. The global prefers-reduced-motion rule in globals.css already
 * neutralises the transitions for anyone who asks.
 *
 * Restraint per the brand: ink and paper only, one 200ms signature ease, a
 * 3% dip. No bounce, no colour flash, nothing that reads as a sale banner.
 */
export function RowCta({
  href,
  label,
  variant = "block",
  className = "",
}: {
  href: string;
  label: string;
  /**
   * "block" fills the width — the mobile treatment, sitting after a grid.
   * "inline" hugs its label — the desktop treatment, sitting beside a
   * headline where a full-width bar would overwhelm the row.
   */
  variant?: "block" | "inline";
  /** Extra utilities from the caller — e.g. `md:hidden` for mobile-only. */
  className?: string;
}) {
  const layout = variant === "inline" ? "inline-flex w-auto shrink-0" : "flex w-full";
  return (
    <Link
      href={href}
      className={`group border-ink text-ink bg-paper text-body-sm hover:bg-ink hover:text-paper active:bg-ink active:text-paper ${layout} min-h-11 select-none items-center justify-center gap-2 rounded-xs border px-5 py-2.5 font-medium transition-[background-color,color,transform] duration-200 ease-[var(--ease-signature)] touch-manipulation active:scale-[0.97] ${className}`}
    >
      {label}
      <ArrowRight
        size={16}
        weight="bold"
        aria-hidden
        // The nudge follows the reading direction, so it still points "onward"
        // once the RTL locales land.
        className="transition-transform duration-200 ease-[var(--ease-signature)] group-hover:translate-x-1 group-active:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1 rtl:group-active:-translate-x-1"
      />
    </Link>
  );
}
