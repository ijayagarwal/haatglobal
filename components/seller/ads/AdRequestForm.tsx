"use client";

/**
 * The haat Ads request form. Everything a planner needs to write a plan —
 * goal, pieces, countries, channels, budget, timing, how to reach the
 * seller — with a live estimate built from the same rules the server
 * stores (lib/ads/rules.ts), so the number never changes after submit.
 */

import Image from "next/image";
import { useActionState, useMemo, useState } from "react";
import { countryName } from "@/components/buyer/browse/labels";
import { Button } from "@/components/ui/Button";
import { type AdRequestState, requestAdCampaign } from "@/lib/ads/actions";
import {
  AD_BUDGET_PRESETS_INR,
  AD_CHANNELS,
  AD_CONTACT_METHODS,
  AD_DURATIONS,
  AD_GOALS,
  AD_MARKETS,
  AD_MAX_PRODUCTS,
  campaignCost,
} from "@/lib/ads/rules";
import { formatCurrency } from "@/lib/i18n/format";
import { t } from "@/lib/i18n/t";
import { channelLabel, goalHint, goalLabel } from "./labels";

export type AdFormProduct = {
  id: string;
  title: string;
  photoUrl: string | null;
  price: string | null;
};

const legend = "text-label text-stone mb-3 block uppercase tracking-[1.5px]";
const chip = (on: boolean) =>
  `rounded-pill text-body-sm inline-flex cursor-pointer items-center gap-2 border px-3.5 py-1.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-madder ${
    on ? "border-ink bg-ink text-paper" : "border-mist bg-paper text-ink hover:border-ink"
  }`;

const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

export function AdRequestForm({
  products,
  minMonthlyBudgetInrMinor,
  managementFeeBps,
  coInvestBps,
  defaultPhone,
}: {
  products: AdFormProduct[];
  minMonthlyBudgetInrMinor: number;
  managementFeeBps: number;
  coInvestBps: number;
  defaultPhone: string | null;
}) {
  const [state, formAction, pending] = useActionState<AdRequestState, FormData>(
    requestAdCampaign,
    null,
  );
  const minRupees = Math.ceil(minMonthlyBudgetInrMinor / 100);
  const [goal, setGoal] = useState<string>("sales");
  const [picked, setPicked] = useState<string[]>([]);
  const [markets, setMarkets] = useState<string[]>(["US", "GB"]);
  const [channels, setChannels] = useState<string[]>(["meta", "google"]);
  const [budget, setBudget] = useState<string>(String(Math.max(minRupees, 10_000)));
  const [days, setDays] = useState<number>(30);
  const [contact, setContact] = useState<string>("whatsapp");

  const toggle = (list: string[], set: (v: string[]) => void, v: string, max?: number) =>
    set(
      list.includes(v)
        ? list.filter((x) => x !== v)
        : max && list.length >= max
          ? list
          : [...list, v],
    );

  const cost = useMemo(() => {
    const rupees = Number(budget.replace(/[,\s]/g, ""));
    return Number.isFinite(rupees) && rupees > 0
      ? campaignCost({
          monthlyBudgetInrMinor: Math.round(rupees) * 100,
          durationDays: days,
          managementFeeBps,
          coInvestBps,
        })
      : null;
  }, [budget, days, managementFeeBps, coInvestBps]);

  const err = (k: string) => state?.fieldErrors?.[k];

  if (state?.ok) {
    return (
      <div role="status" className="border-sage/40 bg-sage-l rounded-card border p-6">
        <p className="font-serif text-h3 text-ink mb-1">{t("ads.statusRequested")}</p>
        <p className="text-body text-ink">{state.message}</p>
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <p className="border-mist bg-paper rounded-card text-body text-stone border p-6">
        {t("ads.formNoPieces")}
      </p>
    );
  }

  return (
    <form action={formAction} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-8">
        <fieldset>
          <legend className={legend}>{t("ads.formGoal")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {AD_GOALS.map((g) => (
              <label
                key={g}
                className={`rounded-card flex cursor-pointer flex-col border p-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-madder ${
                  goal === g ? "border-ink bg-paper" : "border-mist bg-paper hover:border-stone"
                }`}
              >
                <span className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="goal"
                    value={g}
                    checked={goal === g}
                    onChange={() => setGoal(g)}
                    className="accent-ink h-4 w-4"
                  />
                  <span className="text-body text-ink font-medium">{goalLabel(g)}</span>
                </span>
                <span className="text-caption text-stone ps-6">{goalHint(g)}</span>
              </label>
            ))}
          </div>
          <FieldErr message={err("goal")} />
        </fieldset>

        <fieldset>
          <legend className={legend}>{t("ads.formPieces")}</legend>
          <p className="text-caption text-stone -mt-2 mb-3">
            {t("ads.formPiecesHint", { max: AD_MAX_PRODUCTS })}
          </p>
          <ul className="grid max-h-[420px] grid-cols-2 gap-2 overflow-y-auto pe-1 sm:grid-cols-3">
            {products.map((p) => {
              const on = picked.includes(p.id);
              return (
                <li key={p.id}>
                  <label
                    className={`rounded-card flex h-full cursor-pointer flex-col overflow-hidden border bg-paper transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-madder ${
                      on ? "border-ink ring-ink ring-1" : "border-mist hover:border-stone"
                    }`}
                  >
                    <span className="relative block aspect-square bg-paper">
                      {p.photoUrl ? (
                        <Image
                          src={p.photoUrl}
                          alt=""
                          fill
                          sizes="160px"
                          className="object-contain p-1.5"
                        />
                      ) : null}
                      <input
                        type="checkbox"
                        name="productIds"
                        value={p.id}
                        checked={on}
                        onChange={() => toggle(picked, setPicked, p.id, AD_MAX_PRODUCTS)}
                        className="accent-ink absolute start-2 top-2 h-4 w-4"
                      />
                    </span>
                    <span className="text-caption text-ink line-clamp-2 px-2 pt-1.5">
                      {p.title}
                    </span>
                    {p.price && (
                      <span className="text-caption text-stone px-2 pb-2 tabular-nums">
                        {p.price}
                      </span>
                    )}
                  </label>
                </li>
              );
            })}
          </ul>
          <FieldErr message={err("productIds")} />
        </fieldset>

        <fieldset>
          <legend className={legend}>{t("ads.formMarkets")}</legend>
          <div className="flex flex-wrap gap-2">
            {AD_MARKETS.map((m) => (
              <label key={m} className={chip(markets.includes(m))}>
                <input
                  type="checkbox"
                  name="markets"
                  value={m}
                  checked={markets.includes(m)}
                  onChange={() => toggle(markets, setMarkets, m)}
                  className="sr-only"
                />
                {countryName(m)}
              </label>
            ))}
          </div>
          <FieldErr message={err("markets")} />
        </fieldset>

        <fieldset>
          <legend className={legend}>{t("ads.formChannels")}</legend>
          <div className="flex flex-wrap gap-2">
            {AD_CHANNELS.map((c) => (
              <label key={c} className={chip(channels.includes(c))}>
                <input
                  type="checkbox"
                  name="channels"
                  value={c}
                  checked={channels.includes(c)}
                  onChange={() => toggle(channels, setChannels, c)}
                  className="sr-only"
                />
                {channelLabel(c)}
              </label>
            ))}
          </div>
          <FieldErr message={err("channels")} />
        </fieldset>

        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label htmlFor="ads-budget" className={legend}>
              {t("ads.formBudget")}
            </label>
            <input
              id="ads-budget"
              name="monthlyBudgetRupees"
              inputMode="numeric"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="border-mist bg-paper text-body text-ink focus:border-ink h-11 w-full rounded-xs border px-3 tabular-nums outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {AD_BUDGET_PRESETS_INR.filter((p) => p >= minRupees).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setBudget(String(p))}
                  className={`rounded-pill text-caption border px-2.5 py-1 tabular-nums ${
                    Number(budget) === p
                      ? "border-ink bg-ink text-paper"
                      : "border-mist text-stone hover:border-ink hover:text-ink"
                  }`}
                >
                  {inr(p * 100)}
                </button>
              ))}
            </div>
            <p className="text-caption text-stone mt-2">
              {t("ads.formBudgetHint", { min: inr(minMonthlyBudgetInrMinor) })}
            </p>
            <FieldErr message={err("monthlyBudgetRupees")} />
          </div>

          <div>
            <span className={legend}>{t("ads.formDuration")}</span>
            <div className="flex flex-wrap gap-2">
              {AD_DURATIONS.map((d) => (
                <label key={d} className={chip(days === d)}>
                  <input
                    type="radio"
                    name="durationDays"
                    value={d}
                    checked={days === d}
                    onChange={() => setDays(d)}
                    className="sr-only"
                  />
                  {t("ads.formDays", { days: d })}
                </label>
              ))}
            </div>
            <label htmlFor="ads-start" className="text-caption text-stone mt-4 mb-1 block">
              {t("ads.formStart")}
            </label>
            <input
              id="ads-start"
              type="date"
              name="preferredStartOn"
              className="border-mist bg-paper text-body-sm text-ink h-10 rounded-xs border px-3"
            />
          </div>
        </div>

        <fieldset>
          <legend className={legend}>{t("ads.formContact")}</legend>
          <div className="mb-3 flex flex-wrap gap-2">
            {AD_CONTACT_METHODS.map((m) => (
              <label key={m} className={chip(contact === m)}>
                <input
                  type="radio"
                  name="contactMethod"
                  value={m}
                  checked={contact === m}
                  onChange={() => setContact(m)}
                  className="sr-only"
                />
                {m === "whatsapp"
                  ? t("ads.contactWhatsapp")
                  : m === "call"
                    ? t("ads.contactCall")
                    : t("ads.contactEmail")}
              </label>
            ))}
          </div>
          {contact !== "email" && (
            <div className="max-w-xs">
              <label htmlFor="ads-phone" className="text-caption text-stone mb-1 block">
                {t("ads.formPhone")}
              </label>
              <input
                id="ads-phone"
                name="contactPhone"
                type="tel"
                autoComplete="tel"
                defaultValue={defaultPhone ?? ""}
                className="border-mist bg-paper text-body text-ink focus:border-ink h-11 w-full rounded-xs border px-3 outline-none"
              />
              <FieldErr message={err("contactPhone")} />
            </div>
          )}
        </fieldset>

        <div>
          <label htmlFor="ads-note" className={legend}>
            {t("ads.formNote")}
          </label>
          <textarea
            id="ads-note"
            name="sellerNote"
            rows={3}
            maxLength={1000}
            placeholder={t("ads.formNotePlaceholder")}
            className="border-mist bg-paper text-body-sm text-ink focus:border-ink w-full rounded-xs border p-3 outline-none"
          />
          <FieldErr message={err("sellerNote")} />
        </div>
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="border-mist bg-paper rounded-card border p-5">
          <h3 className="font-serif text-h4 text-ink mb-4">{t("ads.estimateTitle")}</h3>
          {cost ? (
            <dl className="text-body-sm flex flex-col gap-2 tabular-nums">
              <Row label={t("ads.estimateSpend", { days })} value={inr(cost.adSpendInrMinor)} />
              <Row label={t("ads.estimateFee")} value={inr(cost.feeInrMinor)} />
              <Row label={t("ads.estimateTotal")} value={inr(cost.sellerPaysInrMinor)} strong />
              {cost.haatAddsInrMinor > 0 && (
                <>
                  <Row
                    label={t("ads.estimateHaatAdds")}
                    value={`+ ${inr(cost.haatAddsInrMinor)}`}
                  />
                  <Row label={t("ads.estimateReach")} value={inr(cost.totalMediaInrMinor)} />
                </>
              )}
            </dl>
          ) : (
            <p className="text-body-sm text-stone">—</p>
          )}
          <p className="text-caption text-stone mt-4">{t("ads.estimateNote")}</p>
          {state && !state.ok && state.message && (
            <p role="alert" className="text-caption text-brick mt-3">
              {state.message}
            </p>
          )}
          <Button type="submit" className="mt-5 w-full" disabled={pending}>
            {pending ? t("ads.sending") : t("ads.submit")}
          </Button>
        </div>
      </aside>
    </form>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 ${
        strong ? "border-mist text-ink border-t pt-2 font-medium" : ""
      }`}
    >
      <dt className={strong ? "text-ink" : "text-stone"}>{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}

function FieldErr({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-caption text-brick mt-2">
      {message}
    </p>
  );
}
