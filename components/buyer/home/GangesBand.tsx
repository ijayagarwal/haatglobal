"use client";

import { ArrowUpRight } from "@phosphor-icons/react";
import { gaEvent } from "@/lib/analytics/ga";
import { t } from "@/lib/i18n/t";

/**
 * <GangesBand /> — the hero's lower edge on the homepage, pointing overseas
 * visitors at Ganges (www.ganges.world), the team's shop-from-India and
 * sourcing service.
 *
 * haat draws the overseas traffic; Ganges is where a visitor who wants
 * something haat doesn't list can still buy it. Every link is UTM-tagged
 * (utm_source=haat) — Ganges's own click tracker keeps those tags and
 * carries them onto its dashboard sign-up links, so leads from here show up
 * as "haat" in the Ganges GA4 property. The `ganges_referral_click` event
 * records the same click on haat's side.
 *
 * Sits on ink directly under the hero so it reads as part of it, whichever
 * hero is live (slideshow, festive or the fallback). Opens a new tab, so
 * the haat visit stays where it was.
 */

const PLACEMENT = "home_hero";

function gangesUrl(path: string, content: string): string {
  const url = new URL(path, "https://www.ganges.world");
  url.searchParams.set("utm_source", "haat");
  url.searchParams.set("utm_medium", "referral");
  url.searchParams.set("utm_campaign", PLACEMENT);
  url.searchParams.set("utm_content", content);
  return url.toString();
}

const SHOP_URL = gangesUrl("/shop-india", "shop_indian_stores");
const SOURCING_URL = gangesUrl("/sourcing", "sourcing");

export function GangesBand() {
  const onClick = (target: "shop" | "sourcing") => () =>
    gaEvent("ganges_referral_click", { link_target: target, placement: PLACEMENT });

  return (
    <section aria-label={t("ganges.regionLabel")} className="bg-ink text-paper">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-6 py-8 md:flex-row md:items-center md:justify-between md:gap-10 md:px-8 md:py-9">
        <div className="max-w-2xl">
          <p className="text-label text-paper/60 uppercase tracking-[2px]">{t("ganges.kicker")}</p>
          <p className="font-serif text-paper mt-2 text-[22px] leading-snug tracking-[-0.3px] md:text-[26px]">
            {t("ganges.headline")}
          </p>
          <p className="text-body-sm text-paper/75 mt-2 leading-relaxed">{t("ganges.body")}</p>
        </div>

        <div className="flex shrink-0 flex-col gap-3 sm:flex-row md:flex-col lg:flex-row">
          <a
            href={SHOP_URL}
            target="_blank"
            rel="noopener"
            onClick={onClick("shop")}
            className="group bg-paper text-ink hover:bg-bone text-body-sm inline-flex min-h-11 items-center justify-center gap-2 rounded-xs px-5 py-2.5 font-medium transition-colors duration-200 ease-[var(--ease-signature)]"
          >
            {t("ganges.shopCta")}
            <ArrowUpRight
              size={16}
              weight="bold"
              aria-hidden
              className="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
            <span className="sr-only">{t("ganges.newTab")}</span>
          </a>
          <a
            href={SOURCING_URL}
            target="_blank"
            rel="noopener"
            onClick={onClick("sourcing")}
            className="group border-paper/40 text-paper hover:border-paper text-body-sm inline-flex min-h-11 items-center justify-center gap-2 rounded-xs border px-5 py-2.5 font-medium transition-colors duration-200 ease-[var(--ease-signature)]"
          >
            {t("ganges.sourcingCta")}
            <ArrowUpRight
              size={16}
              weight="bold"
              aria-hidden
              className="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
            <span className="sr-only">{t("ganges.newTab")}</span>
          </a>
        </div>
      </div>
    </section>
  );
}
