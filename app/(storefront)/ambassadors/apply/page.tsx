import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ApplyForm } from "@/components/ambassadors/ApplyForm";
import { getAmbassadorForUser } from "@/lib/ambassadors/queries";
import { requireUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";
import { resolveCountry } from "@/lib/preferences/country";

export const metadata: Metadata = {
  title: "Apply — Ambassadors of haat",
  robots: { index: false, follow: false },
};

/** Countries offered on the application, India and haat's markets first. */
const COUNTRY_CODES = [
  "IN",
  "US",
  "GB",
  "AE",
  "CA",
  "AU",
  "SG",
  "DE",
  "FR",
  "NL",
  "IT",
  "ES",
  "IE",
  "CH",
  "SE",
  "NO",
  "DK",
  "BE",
  "AT",
  "NZ",
  "JP",
  "MY",
  "HK",
  "SA",
  "QA",
  "KW",
  "OM",
  "BH",
  "ZA",
  "KE",
  "NG",
  "MU",
  "NP",
  "LK",
  "BD",
  "TH",
  "ID",
  "PH",
  "KR",
  "BR",
  "MX",
];

export default async function AmbassadorApplyPage() {
  const profile = await requireUser("/ambassadors/apply");
  const existing = await getAmbassadorForUser(profile.id);
  if (existing) redirect("/ambassador");

  const detected = (await resolveCountry()) ?? "IN";
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const countries = COUNTRY_CODES.map((code) => ({ code, name: names.of(code) ?? code }));
  const defaultCountry = COUNTRY_CODES.includes(detected) ? detected : "IN";

  return (
    <article className="mx-auto max-w-[760px] px-6 py-12 md:px-8 md:py-16">
      <p className="text-label text-stone mb-3 uppercase tracking-[2px]">
        {t("ambassadors.kicker")}
      </p>
      <h1 className="font-serif text-h1 text-ink leading-tight">{t("ambassadors.applyTitle")}</h1>
      <p className="text-body text-stone mt-3 mb-10 max-w-prose">{t("ambassadors.applyBody")}</p>
      <ApplyForm
        defaultName={profile.name ?? ""}
        defaultCountry={defaultCountry}
        countries={countries}
        labels={{
          name: t("ambassadors.applyName"),
          country: t("ambassadors.applyCountry"),
          city: t("ambassadors.applyCity"),
          channels: t("ambassadors.applyChannels"),
          audience: t("ambassadors.applyAudience"),
          links: t("ambassadors.applyLinks"),
          pitch: t("ambassadors.applyPitch"),
          terms: t("ambassadors.applyTerms"),
          submit: t("ambassadors.applySubmit"),
        }}
      />
    </article>
  );
}
