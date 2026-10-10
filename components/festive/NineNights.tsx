import { NAVRATRI_NIGHTS, type NavratriNight, nightDateLabel } from "@/lib/festive/navratri";
import { t } from "@/lib/i18n/t";

/**
 * The nine nights — date, goddess and colour for each, tonight marked.
 * `compact` is the hero's single strip of swatches; the full grid is the
 * landing page's calendar. Colours are named and shown small: information
 * for people dressing for each night, not decoration.
 */
export function NineNights({
  tonight,
  compact = false,
}: {
  tonight: NavratriNight | null;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <ol className="flex flex-wrap items-center gap-1.5" aria-label={t("navratri.nightsTitle")}>
        {NAVRATRI_NIGHTS.map((n) => {
          const on = tonight?.night === n.night;
          return (
            <li
              key={n.night}
              title={`${t("navratri.nightLabel", { night: n.night })} · ${n.goddess} · ${n.colour}`}
              className={`flex items-center gap-1.5 rounded-pill border py-1 ps-1.5 pe-2.5 ${
                on ? "border-ink bg-paper" : "border-mist/80"
              }`}
            >
              <span
                aria-hidden
                className="border-ink/15 inline-block h-3 w-3 rounded-full border"
                style={{ backgroundColor: n.hex }}
              />
              <span className="text-caption text-ink tabular-nums">{n.night}</span>
              <span className="sr-only">
                {n.goddess}, {n.colour}
                {on ? ` — ${t("navratri.tonight")}` : ""}
              </span>
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-9">
      {NAVRATRI_NIGHTS.map((n) => {
        const on = tonight?.night === n.night;
        return (
          <li
            key={n.night}
            aria-current={on ? "date" : undefined}
            className={`rounded-card flex flex-col gap-2 border p-3 ${
              on ? "border-ink bg-paper" : "border-mist bg-paper/60"
            }`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-label text-stone uppercase tracking-[1.5px]">
                {t("navratri.nightLabel", { night: n.night })}
              </span>
              {on && (
                <span className="text-label text-madder uppercase tracking-[1.5px]">
                  {t("navratri.tonight")}
                </span>
              )}
            </span>
            <span className="font-serif text-h4 text-ink">{n.goddess}</span>
            <span className="text-caption text-stone flex items-center gap-1.5">
              <span
                aria-hidden
                className="border-ink/15 inline-block h-3 w-3 shrink-0 rounded-full border"
                style={{ backgroundColor: n.hex }}
              />
              {n.colour}
            </span>
            <span className="text-caption text-stone/80">{nightDateLabel(n.date)}</span>
          </li>
        );
      })}
    </ol>
  );
}
