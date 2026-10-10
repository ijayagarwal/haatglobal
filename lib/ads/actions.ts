"use server";

/**
 * haat Ads — seller actions: request a campaign, approve the team's plan,
 * withdraw before launch. Every action re-checks that the campaign (and
 * every product on it) belongs to the signed-in seller.
 */

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { adCampaigns, auditLogs, products, sellers } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/i18n/format";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { getSettings } from "@/lib/settings";
import {
  AD_MAX_OPEN_PER_SELLER,
  isOpenCampaign,
  makeCampaignCode,
  sellerCanApprove,
  sellerCanCancel,
} from "./rules";
import { adRequestSchema } from "./schemas";

export type AdRequestState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
} | null;

async function sellerFor(path: string) {
  const profile = await requireSeller(path);
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  return { profile, seller: seller ?? null };
}

export async function requestAdCampaign(
  _prev: AdRequestState,
  form: FormData,
): Promise<AdRequestState> {
  const { profile, seller } = await sellerFor("/seller/ads");
  if (!seller) return { ok: false, message: "Finish setting up your seller account first." };

  const settings = await getSettings("ads");
  if (!settings.enabled) {
    return { ok: false, message: "New campaign requests are paused right now — check back soon." };
  }

  const parsed = adRequestSchema.safeParse({
    goal: form.get("goal"),
    productIds: form.getAll("productIds").map(String),
    markets: form.getAll("markets").map(String),
    channels: form.getAll("channels").map(String),
    monthlyBudgetRupees: String(form.get("monthlyBudgetRupees") ?? "").replace(/[,\s₹]/g, ""),
    durationDays: form.get("durationDays"),
    preferredStartOn: form.get("preferredStartOn") ?? undefined,
    contactMethod: form.get("contactMethod"),
    contactPhone: form.get("contactPhone") ?? undefined,
    sellerNote: form.get("sellerNote") ?? undefined,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fieldErrors[key] ??= issue.message;
    }
    return { ok: false, message: "A few things need a look.", fieldErrors };
  }
  const input = parsed.data;

  const budgetInrMinor = input.monthlyBudgetRupees * 100;
  if (budgetInrMinor < settings.minMonthlyBudgetInrMinor) {
    return {
      ok: false,
      message: "A few things need a look.",
      fieldErrors: {
        monthlyBudgetRupees: `The smallest monthly budget we run is ${formatCurrency(
          settings.minMonthlyBudgetInrMinor,
          "INR",
          { fromMinor: true },
        )}.`,
      },
    };
  }

  // Only the seller's own, live listings can be advertised.
  const owned = await db
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        inArray(products.id, input.productIds),
        eq(products.sellerId, seller.id),
        eq(products.status, "published"),
      ),
    );
  if (owned.length !== new Set(input.productIds).size) {
    return {
      ok: false,
      message: "Some of those pieces aren't live on haat any more — refresh and pick again.",
    };
  }

  const existing = await db
    .select({ status: adCampaigns.status })
    .from(adCampaigns)
    .where(eq(adCampaigns.sellerId, seller.id));
  if (existing.filter((c) => isOpenCampaign(c.status)).length >= AD_MAX_OPEN_PER_SELLER) {
    return {
      ok: false,
      message: `You already have ${AD_MAX_OPEN_PER_SELLER} campaigns in progress — we'll get those moving first.`,
    };
  }

  const code = makeCampaignCode();
  try {
    const [created] = await db
      .insert(adCampaigns)
      .values({
        code,
        sellerId: seller.id,
        requestedByUserId: profile.id,
        goal: input.goal,
        channels: input.channels,
        markets: input.markets,
        productIds: [...new Set(input.productIds)],
        monthlyBudgetInrMinor: budgetInrMinor,
        durationDays: input.durationDays,
        preferredStartOn: input.preferredStartOn ?? null,
        contactMethod: input.contactMethod,
        contactPhone: input.contactPhone ?? null,
        sellerNote: input.sellerNote ?? null,
        managementFeeBps: settings.managementFeeBps,
        coInvestBps: settings.coInvestBps,
      })
      .returning({ id: adCampaigns.id, code: adCampaigns.code });
    await db.insert(auditLogs).values({
      actorId: profile.id,
      action: "ads.campaign_requested",
      targetType: "ad_campaign",
      targetId: created?.id ?? null,
      payload: { code, goal: input.goal, monthlyBudgetInrMinor: budgetInrMinor },
    });
    log.info({ code, sellerId: seller.id }, "ads: campaign requested");
  } catch (err) {
    captureException(err, { tags: { area: "ads", action: "request" } });
    return { ok: false, message: "We couldn't send that just now — please try again." };
  }
  // Saved — refresh the pages outside the try, so a cache hiccup can never
  // tell the seller their (stored) request failed.
  revalidatePath("/seller/ads");
  revalidatePath("/admin/ads");
  return {
    ok: true,
    message: `Request ${code} is with our ads team. We'll be in touch within 2 working days with a plan.`,
  };
}

async function ownedCampaign(form: FormData) {
  const { profile, seller } = await sellerFor("/seller/ads");
  const id = String(form.get("campaignId") ?? "");
  if (!seller || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [campaign] = await db
    .select()
    .from(adCampaigns)
    .where(and(eq(adCampaigns.id, id), eq(adCampaigns.sellerId, seller.id)))
    .limit(1);
  return campaign ? { profile, campaign } : null;
}

/** The seller accepts the team's plan; the team then collects the budget and launches. */
export async function approveAdPlan(form: FormData): Promise<void> {
  const owned = await ownedCampaign(form);
  if (!owned || !sellerCanApprove(owned.campaign.status)) return;
  const now = new Date();
  await db
    .update(adCampaigns)
    .set({ status: "approved", approvedAt: now, updatedAt: now })
    .where(and(eq(adCampaigns.id, owned.campaign.id), eq(adCampaigns.status, "proposed")));
  await db.insert(auditLogs).values({
    actorId: owned.profile.id,
    action: "ads.plan_approved",
    targetType: "ad_campaign",
    targetId: owned.campaign.id,
    payload: { code: owned.campaign.code },
  });
  revalidatePath("/seller/ads");
  revalidatePath("/admin/ads");
}

/** Ask the team to rework the plan (proposed → in_review), with a note. */
export async function requestPlanChanges(form: FormData): Promise<void> {
  const owned = await ownedCampaign(form);
  if (!owned || owned.campaign.status !== "proposed") return;
  const note = String(form.get("note") ?? "")
    .trim()
    .slice(0, 1000);
  const now = new Date();
  await db
    .update(adCampaigns)
    .set({
      status: "in_review",
      sellerNote: note
        ? [owned.campaign.sellerNote, `Changes asked (${now.toISOString().slice(0, 10)}): ${note}`]
            .filter(Boolean)
            .join("\n\n")
        : owned.campaign.sellerNote,
      updatedAt: now,
    })
    .where(and(eq(adCampaigns.id, owned.campaign.id), eq(adCampaigns.status, "proposed")));
  await db.insert(auditLogs).values({
    actorId: owned.profile.id,
    action: "ads.plan_changes_requested",
    targetType: "ad_campaign",
    targetId: owned.campaign.id,
    payload: { code: owned.campaign.code, note },
  });
  revalidatePath("/seller/ads");
  revalidatePath("/admin/ads");
}

export async function cancelAdCampaign(form: FormData): Promise<void> {
  const owned = await ownedCampaign(form);
  if (!owned) return;
  const paid = owned.campaign.amountPaidInrMinor !== null && owned.campaign.amountPaidInrMinor > 0;
  if (!sellerCanCancel(owned.campaign.status, paid)) return;
  const now = new Date();
  await db
    .update(adCampaigns)
    .set({ status: "cancelled", cancelledAt: now, updatedAt: now })
    .where(eq(adCampaigns.id, owned.campaign.id));
  await db.insert(auditLogs).values({
    actorId: owned.profile.id,
    action: "ads.campaign_cancelled",
    targetType: "ad_campaign",
    targetId: owned.campaign.id,
    payload: { code: owned.campaign.code, from: owned.campaign.status },
  });
  revalidatePath("/seller/ads");
  revalidatePath("/admin/ads");
}
