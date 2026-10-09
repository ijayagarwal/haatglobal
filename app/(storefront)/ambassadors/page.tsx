import type { Metadata } from "next";
import Link from "next/link";
import { getAmbassadorForUser } from "@/lib/ambassadors/queries";
import { getProfile } from "@/lib/auth/session";
import { formatCurrency } from "@/lib/i18n/format";
import { t } from "@/lib/i18n/t";
import { listPriceFromSellerPrice } from "@/lib/pricing/markup";
import { getSettingsMany } from "@/lib/settings";
import { bpsLabel } from "@/lib/settings/schema";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  title: "Ambassadors of haat — share India's makers and earn",
  description:
    "Share pieces from India's finest makers and earn on every order — or resell at your own price. haat handles payment, shipping, customs and returns.",
  alternates: { canonical: `${siteInfo.url}/ambassadors` },
};

const inr = (paise: number) =>
  formatCurrency(paise, "INR", { fromMinor: true, hideDecimals: true });

/**
 * /ambassadors — the programme, explained plainly.
 *
 * Every number on this page is read from the live settings (commission,
 * attribution window, payout minimum, margin), so the page can never promise
 * terms the system doesn't apply.
 */
export default async function AmbassadorsLandingPage() {
  const [profile, settings] = await Promise.all([
    getProfile(),
    getSettingsMany("ambassadors", "pricing"),
  ]);
  const amb = settings.ambassadors;
  const existing = profile ? await getAmbassadorForUser(profile.id) : null;
  const rate = bpsLabel(amb.commissionBps);

  // Worked example from the live settings: a ₹2,000 maker price.
  const makerPrice = 2_000_00;
  const listPrice = listPriceFromSellerPrice(makerPrice, settings.pricing.markupBps);
  const commission = Math.floor((makerPrice * amb.commissionBps) / 10_000);
  const resalePrice = Math.ceil((listPrice * 1.2) / 10_000) * 10_000; // ~20% above haat
  const resaleTotal = commission + (resalePrice - listPrice);

  const cta = existing ? (
    <Link
      href="/ambassador"
      className="bg-ink text-paper hover:bg-ink-soft inline-flex h-12 items-center rounded-xs px-6 text-[15px] font-medium"
    >
      {t("ambassadors.dashboardCta")}
    </Link>
  ) : (
    <Link
      href={profile ? "/ambassadors/apply" : "/login?next=/ambassadors/apply"}
      className="bg-ink text-paper hover:bg-ink-soft inline-flex h-12 items-center rounded-xs px-6 text-[15px] font-medium"
    >
      {profile ? t("ambassadors.applyCta") : t("ambassadors.signInToApply")}
    </Link>
  );

  return (
    <article className="mx-auto max-w-[1080px] px-6 py-12 md:px-8 md:py-20">
      <header className="max-w-3xl">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">
          {t("ambassadors.kicker")}
        </p>
        <h1 className="font-serif text-h1 md:text-display text-ink leading-[1.05] tracking-[-1px]">
          {t("ambassadors.heroTitle")}
        </h1>
        <p className="text-body text-stone mt-5 max-w-prose leading-relaxed">
          {t("ambassadors.heroBody", { rate })}
        </p>
        <div className="mt-8">{cta}</div>
      </header>

      <section className="mt-16 md:mt-24">
        <h2 className="font-serif text-h2 text-ink mb-6">{t("ambassadors.howTitle")}</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="border-mist bg-paper rounded-card border p-6">
            <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">01</p>
            <h3 className="font-serif text-h3 text-ink mb-2">{t("ambassadors.shareTitle")}</h3>
            <p className="text-body-sm text-stone leading-relaxed">
              {t("ambassadors.shareBody", { rate, days: amb.cookieDays })}
            </p>
          </div>
          <div className="border-mist bg-paper rounded-card border p-6">
            <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">02</p>
            <h3 className="font-serif text-h3 text-ink mb-2">{t("ambassadors.resellTitle")}</h3>
            <p className="text-body-sm text-stone leading-relaxed">
              {t("ambassadors.resellBody", { rate })}
            </p>
          </div>
        </div>
      </section>

      <section className="border-mist bg-bone-d/50 mt-12 rounded-card border p-6 md:p-8">
        <h2 className="font-serif text-h3 text-ink mb-3">{t("ambassadors.exampleTitle")}</h2>
        <p className="text-body text-ink max-w-prose leading-relaxed">
          {t("ambassadors.exampleBody", {
            makerPrice: inr(makerPrice),
            listPrice: inr(listPrice),
            commission: inr(commission),
            resalePrice: inr(resalePrice),
            resaleTotal: inr(resaleTotal),
          })}
        </p>
      </section>

      <section className="mt-16">
        <h2 className="font-serif text-h2 text-ink mb-6">{t("ambassadors.whyTitle")}</h2>
        <ul className="grid gap-4 md:grid-cols-2">
          {(["whyMakers", "whyPayments", "whyShipping", "whyPayouts"] as const).map((k) => (
            <li key={k} className="border-mist border-t pt-4 text-body text-ink">
              {t(`ambassadors.${k}`)}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-16 max-w-3xl">
        <h2 className="font-serif text-h2 text-ink mb-6">{t("ambassadors.faqTitle")}</h2>
        <dl className="divide-mist divide-y">
          {(
            [
              ["faqWhoQ", "faqWhoA"],
              ["faqWhenQ", "faqWhenA"],
              ["faqCostQ", "faqCostA"],
              ["faqSelfQ", "faqSelfA"],
            ] as const
          ).map(([q, a]) => (
            <div key={q} className="py-5">
              <dt className="font-serif text-h4 text-ink">{t(`ambassadors.${q}`)}</dt>
              <dd className="text-body-sm text-stone mt-2 leading-relaxed">
                {t(`ambassadors.${a}`, { minimum: inr(amb.minPayoutInrMinor) })}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className="mt-16">{cta}</footer>
    </article>
  );
}
