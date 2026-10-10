"use server";

/**
 * Admin settings writes — economics (margin, ambassador programme, seller
 * payouts) and the shipping rate card.
 *
 * Every save: requireAdmin → parse the form → validate against the bounded
 * schema (lib/settings/schema.ts) → check cross-section invariants → upsert
 * → audit-log before/after → drop the settings cache. A margin change also
 * reprices the whole catalogue in the same request so buyers never see a
 * mix of old and new list prices for long.
 */

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { auditLogs, platformSettings } from "@/lib/db/schema";
import { repriceCatalogue } from "@/lib/pricing/reprice";
import { getSettings, invalidateSettingsCache } from "@/lib/settings";
import {
  type AdsSettings,
  type AmbassadorSettings,
  adsSettingsSchema,
  ambassadorSettingsSchema,
  bpsLabel,
  checkEconomicsInvariants,
  DEFAULT_SHIPPING,
  type PayoutSettings,
  type PricingSettings,
  payoutSettingsSchema,
  pricingSettingsSchema,
  type SettingsSection,
  type ShippingSettings,
  shippingSettingsSchema,
} from "@/lib/settings/schema";

export type SettingsActionState = { ok: boolean; message?: string } | null;

async function upsert(section: SettingsSection, value: unknown, actorId: string, before: unknown) {
  await db
    .insert(platformSettings)
    .values({ key: section, value: value as Record<string, unknown>, updatedByUserId: actorId })
    .onConflictDoUpdate({
      target: platformSettings.key,
      set: {
        value: value as Record<string, unknown>,
        updatedByUserId: actorId,
        updatedAt: new Date(),
      },
    });
  await db.insert(auditLogs).values({
    actorId,
    action: `settings.${section}`,
    targetType: "platform_settings",
    payload: { before, after: value } as Record<string, unknown>,
  });
  invalidateSettingsCache(section);
}

/** "25" → 2500 bps; "12.5" → 1250. NaN on junk. */
function pctToBps(raw: FormDataEntryValue | null): number {
  const n = Number(String(raw ?? "").trim());
  return Number.isFinite(n) ? Math.round(n * 100) : Number.NaN;
}
/** "1,000" / "1000" rupees → paise. */
function rupeesToPaise(raw: FormDataEntryValue | null): number {
  const n = Number(String(raw ?? "").replace(/[,\s₹]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : Number.NaN;
}

export async function saveEconomicsSettings(
  _prev: SettingsActionState,
  form: FormData,
): Promise<SettingsActionState> {
  const admin = await requireAdmin("/admin/settings");

  const pricing = pricingSettingsSchema.safeParse({
    markupBps: pctToBps(form.get("markupPercent")),
  } satisfies Partial<PricingSettings>);
  const ambassadors = ambassadorSettingsSchema.safeParse({
    enabled: form.get("ambEnabled") === "on",
    commissionBps: pctToBps(form.get("ambCommissionPercent")),
    cookieDays: Number(form.get("ambCookieDays")),
    minPayoutInrMinor: rupeesToPaise(form.get("ambMinPayoutRupees")),
    resaleMaxMarginBps: pctToBps(form.get("ambResaleMaxPercent")),
    autoApprove: form.get("ambAutoApprove") === "on",
  } satisfies Partial<AmbassadorSettings>);
  const payouts = payoutSettingsSchema.safeParse({
    passThroughLogistics: form.get("passThroughLogistics") === "on",
    minPayoutInrMinor: rupeesToPaise(form.get("sellerMinPayoutRupees")),
  } satisfies Partial<PayoutSettings>);

  if (!pricing.success) return { ok: false, message: "Margin must be between 0% and 100%." };
  if (!ambassadors.success) {
    return {
      ok: false,
      message: `Ambassador settings: ${ambassadors.error.issues[0]?.path.join(".")} — ${ambassadors.error.issues[0]?.message}`,
    };
  }
  if (!payouts.success) {
    return { ok: false, message: `Seller payouts: ${payouts.error.issues[0]?.message}` };
  }
  const invariant = checkEconomicsInvariants(pricing.data, ambassadors.data);
  if (invariant) return { ok: false, message: invariant };

  const [beforePricing, beforeAmb, beforePayouts] = await Promise.all([
    getSettings("pricing"),
    getSettings("ambassadors"),
    getSettings("payouts"),
  ]);
  await upsert("pricing", pricing.data, admin.id, beforePricing);
  await upsert("ambassadors", ambassadors.data, admin.id, beforeAmb);
  await upsert("payouts", payouts.data, admin.id, beforePayouts);

  let repriceNote = "";
  if (beforePricing.markupBps !== pricing.data.markupBps) {
    const summary = await repriceCatalogue(pricing.data.markupBps);
    repriceNote = ` Catalogue repriced at ${bpsLabel(pricing.data.markupBps)}: ${summary.productsRepriced} products, ${summary.variantsRepriced} variants.`;
    await db.insert(auditLogs).values({
      actorId: admin.id,
      action: "pricing.catalogue_repriced",
      payload: { from: beforePricing.markupBps, to: pricing.data.markupBps, ...summary },
    });
  }

  revalidatePath("/", "layout");
  return { ok: true, message: `Saved.${repriceNote}` };
}

/** haat Ads terms — applied to requests made from now on (each campaign locks its own). */
export async function saveAdsSettings(
  _prev: SettingsActionState,
  form: FormData,
): Promise<SettingsActionState> {
  const admin = await requireAdmin("/admin/settings");
  const parsed = adsSettingsSchema.safeParse({
    enabled: form.get("adsEnabled") === "on",
    managementFeeBps: pctToBps(form.get("adsFeePercent")),
    coInvestBps: pctToBps(form.get("adsCoInvestPercent")),
    minMonthlyBudgetInrMinor: rupeesToPaise(form.get("adsMinBudgetRupees")),
  } satisfies Partial<AdsSettings>);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, message: `haat Ads: ${issue?.path.join(".")} — ${issue?.message}` };
  }
  const before = await getSettings("ads");
  await upsert("ads", parsed.data, admin.id, before);
  revalidatePath("/seller/ads");
  revalidatePath("/admin/ads");
  return { ok: true, message: "haat Ads terms saved — new requests use them." };
}

const DESTINATIONS = Object.keys(DEFAULT_SHIPPING.rates);

export async function saveShippingSettings(
  _prev: SettingsActionState,
  form: FormData,
): Promise<SettingsActionState> {
  const admin = await requireAdmin("/admin/settings/shipping");
  const num = (k: string) => Number(String(form.get(k) ?? "").replace(/[,\s₹]/g, ""));
  const tariff = (prefix: string) => ({
    baseInr: num(`${prefix}.base`),
    per500gInr: num(`${prefix}.per500g`),
    etaMin: num(`${prefix}.etaMin`),
    etaMax: num(`${prefix}.etaMax`),
  });
  const candidate: ShippingSettings = {
    rates: Object.fromEntries(DESTINATIONS.map((c) => [c, tariff(c)])),
    restOfWorld: tariff("ROW"),
    maxWeightG: Math.round(num("maxWeightKg") * 1000),
  };
  const parsed = shippingSettingsSchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: `Check ${issue?.path.join(" → ") || "the rate card"}: ${issue?.message}`,
    };
  }
  const before = await getSettings("shipping");
  await upsert("shipping", parsed.data, admin.id, before);
  revalidatePath("/", "layout");
  return { ok: true, message: "Rate card saved — checkout uses it from now on." };
}

export async function resetShippingSettings(
  _prev: SettingsActionState,
  _form: FormData,
): Promise<SettingsActionState> {
  const admin = await requireAdmin("/admin/settings/shipping");
  const before = await getSettings("shipping");
  await upsert("shipping", DEFAULT_SHIPPING, admin.id, before);
  revalidatePath("/", "layout");
  return { ok: true, message: "Rate card reset to the launch defaults." };
}
