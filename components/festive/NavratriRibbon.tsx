import Link from "next/link";
import { daysUntilNavratri, isNavratriLive, navratriNightOn } from "@/lib/festive/navratri";
import { t } from "@/lib/i18n/t";

/**
 * A quiet line above the nav while Navratri is on — tonight's night,
 * goddess and colour during the festival, the countdown before it. Gone by
 * itself the moment the ninth night ends (lib/festive/navratri.ts).
 */
export function NavratriRibbon({ now = new Date() }: { now?: Date }) {
  if (!isNavratriLive(now)) return null;
  const night = navratriNightOn(now);
  const days = daysUntilNavratri(now);

  return (
    <div className="bg-ink text-bone">
      <p className="text-caption mx-auto flex max-w-[1280px] flex-wrap items-center justify-center gap-x-3 gap-y-1 px-6 py-2 text-center md:px-8">
        <span className="inline-flex items-center gap-2">
          {night && (
            <span
              aria-hidden
              className="border-bone/40 inline-block h-2.5 w-2.5 shrink-0 rounded-full border"
              style={{ backgroundColor: night.hex }}
            />
          )}
          {night
            ? t("navratri.ribbonNight", {
                night: night.night,
                goddess: night.goddess,
                colour: night.colour.toLowerCase(),
              })
            : t("navratri.ribbonBefore", {
                when:
                  days <= 1 ? t("navratri.ribbonTomorrow") : t("navratri.ribbonInDays", { days }),
              })}
        </span>
        <Link
          href="/navratri"
          className="text-bone underline decoration-bone/40 underline-offset-4 hover:decoration-bone"
        >
          {t("navratri.ribbonCta")} →
        </Link>
      </p>
    </div>
  );
}
