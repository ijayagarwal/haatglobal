import { ChartLineUp, Globe, IdentificationCard, UsersThree } from "@phosphor-icons/react/dist/ssr";
import { eq } from "drizzle-orm";
import { AdRequestForm } from "@/components/seller/ads/AdRequestForm";
import { CampaignCard } from "@/components/seller/ads/CampaignCard";
import {
  loadCampaignProducts,
  loadPromotableProducts,
  loadSellerCampaigns,
} from "@/lib/ads/queries";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/i18n/format";
import { t } from "@/lib/i18n/t";
import { formatListPrice } from "@/lib/pricing/display-price";
import { getSettings } from "@/lib/settings";
import { bpsLabel } from "@/lib/settings/schema";

export const metadata = { title: "haat Ads — let our team run your ads" };

const WHY: Array<{ Icon: typeof Globe; title: string; body: string }> = [
  { Icon: UsersThree, title: t("ads.why1Title"), body: t("ads.why1Body") },
  { Icon: IdentificationCard, title: t("ads.why2Title"), body: t("ads.why2Body") },
  { Icon: Globe, title: t("ads.why3Title"), body: t("ads.why3Body") },
  { Icon: ChartLineUp, title: t("ads.why4Title"), body: t("ads.why4Body") },
];

/**
 * /seller/ads — haat Ads. Makers want ads but have no ad account, no card
 * the platforms take and no time to learn them; haat's ads team runs the
 * campaigns for them. This page pitches it, takes the request, and is where
 * the seller approves the plan and follows the results.
 */
export default async function SellerAdsPage() {
  const profile = await requireSeller("/seller/ads");
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  const settings = await getSettings("ads");
  const [promotable, campaigns] = seller
    ? await Promise.all([loadPromotableProducts(seller.id), loadSellerCampaigns(seller.id)])
    : [[], []];
  // Products named on campaigns (they may since have been archived).
  const campaignProducts = await loadCampaignProducts([
    ...new Set(campaigns.flatMap((c) => c.productIds)),
  ]);
  const productTitles = new Map(campaignProducts.map((p) => [p.id, p.title]));
  const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

  return (
    <div className="flex flex-col gap-14">
      <header className="max-w-3xl">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">{t("ads.kicker")}</p>
        <h1 className="font-serif text-h1 text-ink mb-4 tracking-[-1px]">{t("ads.title")}</h1>
        <p className="text-body-lg text-stone">{t("ads.lede")}</p>
      </header>

      <section aria-labelledby="ads-why">
        <h2 id="ads-why" className="sr-only">
          {t("ads.whyTitle")}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WHY.map(({ Icon, title, body }) => (
            <li key={title} className="border-mist bg-paper rounded-card border p-5">
              <Icon size={24} weight="light" className="text-madder mb-3" aria-hidden />
              <p className="font-serif text-h4 text-ink mb-1">{title}</p>
              <p className="text-body-sm text-stone">{body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div>
          <h2 className="font-serif text-h3 text-ink mb-4">{t("ads.howTitle")}</h2>
          <ol className="flex flex-col gap-3">
            {[t("ads.how1"), t("ads.how2"), t("ads.how3"), t("ads.how4")].map((step, i) => (
              <li key={step} className="text-body text-ink flex gap-3">
                <span className="font-serif text-madder w-5 shrink-0 tabular-nums">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </div>
        <div className="border-mist bg-bone-d rounded-card border p-6">
          <h2 className="font-serif text-h3 text-ink mb-4">{t("ads.pricingTitle")}</h2>
          <ul className="text-body text-ink flex flex-col gap-2">
            <li>{t("ads.pricingBudget", { min: inr(settings.minMonthlyBudgetInrMinor) })}</li>
            <li>
              {settings.managementFeeBps > 0
                ? t("ads.pricingFee", { fee: bpsLabel(settings.managementFeeBps) })
                : t("ads.pricingFeeFree")}
            </li>
            {settings.coInvestBps > 0 && (
              <li className="text-madder">
                {t("ads.pricingCoInvest", { pct: bpsLabel(settings.coInvestBps) })}
              </li>
            )}
            <li className="text-body-sm text-stone">{t("ads.pricingNoMediaMarkup")}</li>
          </ul>
        </div>
      </section>

      {campaigns.length > 0 && (
        <section aria-labelledby="ads-list">
          <h2 id="ads-list" className="font-serif text-h2 text-ink mb-5">
            {t("ads.listTitle")}
          </h2>
          <ul className="flex flex-col gap-4">
            {campaigns.map((c) => (
              <li key={c.id}>
                <CampaignCard
                  campaign={c}
                  productTitles={c.productIds.map((id) => productTitles.get(id) ?? "—")}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section id="request" aria-labelledby="ads-form" className="scroll-mt-24">
        <h2 id="ads-form" className="font-serif text-h2 text-ink mb-6">
          {t("ads.formTitle")}
        </h2>
        {settings.enabled ? (
          <AdRequestForm
            products={promotable.map((p) => ({
              id: p.id,
              title: p.title,
              photoUrl: p.photoUrl,
              price: p.basePriceInr !== null ? formatListPrice(p.basePriceInr, "INR") : null,
            }))}
            minMonthlyBudgetInrMinor={settings.minMonthlyBudgetInrMinor}
            managementFeeBps={settings.managementFeeBps}
            coInvestBps={settings.coInvestBps}
            defaultPhone={profile.phone ?? null}
          />
        ) : (
          <div className="border-mist bg-paper rounded-card border p-6">
            <p className="font-serif text-h4 text-ink mb-1">{t("ads.pausedTitle")}</p>
            <p className="text-body-sm text-stone">{t("ads.pausedBody")}</p>
          </div>
        )}
        {campaigns.length === 0 && (
          <p className="text-caption text-stone mt-4">{t("ads.listEmpty")}</p>
        )}
      </section>

      <section aria-labelledby="ads-faq" className="max-w-3xl">
        <h2 id="ads-faq" className="font-serif text-h3 text-ink mb-4">
          {t("ads.faqTitle")}
        </h2>
        <div className="divide-mist border-mist divide-y border-y">
          {(
            [
              [t("ads.faq1Q"), t("ads.faq1A")],
              [t("ads.faq2Q"), t("ads.faq2A")],
              [t("ads.faq3Q"), t("ads.faq3A")],
              [t("ads.faq4Q"), t("ads.faq4A")],
            ] as const
          ).map(([q, a]) => (
            <details key={q} className="group py-4">
              <summary className="text-body text-ink cursor-pointer list-none font-medium">
                {q}
              </summary>
              <p className="text-body-sm text-stone mt-2">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
