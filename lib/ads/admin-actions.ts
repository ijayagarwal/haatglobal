"use server";

/**
 * haat Ads — the ads team's actions on a campaign. One entry point with an
 * `intent`, so the admin detail page is a set of small forms. Each step:
 * requireAdmin → validate → check the transition (lib/ads/rules.ts) →
 * update guarded on the current status (two admins can't double-apply) →
 * audit-log → tell the seller when it's news to them.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import {
  type AdCampaign,
  type AdCampaignStatus,
  adCampaigns,
  auditLogs,
  sellers,
} from "@/lib/db/schema";
import { createNotification } from "@/lib/notifications/create";
import { canTransition } from "./rules";

export type AdAdminState = { ok: boolean; message?: string } | null;

const INTENTS = [
  "review",
  "propose",
  "payment",
  "live",
  "results",
  "complete",
  "decline",
  "note",
] as const;
type Intent = (typeof INTENTS)[number];

function rupees(raw: FormDataEntryValue | null): number | null {
  const s = String(raw ?? "")
    .replace(/[,\s₹]/g, "")
    .trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : Number.NaN;
}
function count(raw: FormDataEntryValue | null): number | null {
  const s = String(raw ?? "")
    .replace(/[,\s]/g, "")
    .trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 0 ? n : Number.NaN;
}
function isoDate(raw: FormDataEntryValue | null): string | null {
  const s = String(raw ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}
function text(raw: FormDataEntryValue | null, max: number): string {
  return String(raw ?? "")
    .trim()
    .slice(0, max);
}

async function notifySeller(
  campaign: AdCampaign,
  title: string,
  body: string,
  dedupe: string,
): Promise<void> {
  const [seller] = await db
    .select({ userId: sellers.userId })
    .from(sellers)
    .where(eq(sellers.id, campaign.sellerId))
    .limit(1);
  if (!seller?.userId) return;
  await createNotification({
    userId: seller.userId,
    kind: "ad_campaign_update",
    title,
    body,
    href: "/seller/ads",
    payload: { campaignId: campaign.id, code: campaign.code },
    dedupeKey: `ads:${campaign.id}:${dedupe}`,
  });
}

export async function updateAdCampaign(_prev: AdAdminState, form: FormData): Promise<AdAdminState> {
  const admin = await requireAdmin("/admin/ads");
  const id = String(form.get("campaignId") ?? "");
  const intent = String(form.get("intent") ?? "") as Intent;
  if (!(INTENTS as readonly string[]).includes(intent))
    return { ok: false, message: "Unknown step." };

  const [campaign] = await db.select().from(adCampaigns).where(eq(adCampaigns.id, id)).limit(1);
  if (!campaign) return { ok: false, message: "That campaign no longer exists." };

  const now = new Date();
  let to: AdCampaignStatus | null = null;
  let patch: Partial<typeof adCampaigns.$inferInsert> = {};
  let notice: { title: string; body: string } | null = null;

  switch (intent) {
    case "review":
      to = "in_review";
      break;

    case "propose": {
      const planText = text(form.get("planText"), 6000);
      const budget = rupees(form.get("proposedBudgetRupees"));
      const feeInput = rupees(form.get("proposedFeeRupees"));
      const startsOn = isoDate(form.get("startsOn"));
      const endsOn = isoDate(form.get("endsOn"));
      if (planText.length < 20) {
        return { ok: false, message: "Write the plan out — channels, audience, creative, timing." };
      }
      if (budget === null || Number.isNaN(budget) || budget <= 0) {
        return { ok: false, message: "Set the total ad spend for the campaign." };
      }
      if (feeInput !== null && Number.isNaN(feeInput)) {
        return { ok: false, message: "The fee must be a rupee amount." };
      }
      if (!startsOn || !endsOn || endsOn < startsOn) {
        return { ok: false, message: "Set a start date and an end date after it." };
      }
      // Fee defaults to the agreed rate on the agreed spend.
      const fee = feeInput ?? Math.floor((budget * campaign.managementFeeBps) / 10_000);
      to = "proposed";
      patch = {
        planText,
        proposedBudgetInrMinor: budget,
        proposedFeeInrMinor: fee,
        startsOn,
        endsOn,
        proposedAt: now,
        declineReason: null,
      };
      notice = {
        title: `Your ad plan ${campaign.code} is ready`,
        body: "Our ads team has written your campaign plan. Review it and approve to go live.",
      };
      break;
    }

    case "payment": {
      const amount = rupees(form.get("amountPaidRupees"));
      const ref = text(form.get("paymentRef"), 120);
      if (amount === null || Number.isNaN(amount) || amount <= 0) {
        return { ok: false, message: "Enter the amount received." };
      }
      if (!ref) return { ok: false, message: "Add the UTR / transaction reference." };
      if (campaign.status !== "approved" && campaign.status !== "live") {
        return { ok: false, message: "Record payment once the seller has approved the plan." };
      }
      patch = { amountPaidInrMinor: amount, paymentRef: ref, paidAt: now };
      break;
    }

    case "live": {
      const paid = (campaign.amountPaidInrMinor ?? 0) > 0;
      if (!paid && form.get("launchUnpaid") !== "on") {
        return {
          ok: false,
          message: "No payment recorded yet — record it, or tick “launch before payment”.",
        };
      }
      to = "live";
      patch = { liveAt: now };
      notice = {
        title: `Your campaign ${campaign.code} is live`,
        body: "Your ads are running. We'll share spend, clicks and orders as they come in.",
      };
      break;
    }

    case "results": {
      const spend = rupees(form.get("spendRupees"));
      const sales = rupees(form.get("salesRupees"));
      const impressions = count(form.get("impressions"));
      const clicks = count(form.get("clicks"));
      const orders = count(form.get("orders"));
      for (const v of [spend, sales, impressions, clicks, orders]) {
        if (v !== null && Number.isNaN(v)) {
          return { ok: false, message: "Results must be whole, non-negative numbers." };
        }
      }
      if (campaign.status !== "live" && campaign.status !== "completed") {
        return { ok: false, message: "Results go on live or finished campaigns." };
      }
      patch = {
        spendInrMinor: spend,
        salesInrMinor: sales,
        impressions,
        clicks,
        orders,
        resultsNote: text(form.get("resultsNote"), 2000) || null,
        resultsUpdatedAt: now,
      };
      break;
    }

    case "complete":
      to = "completed";
      patch = { completedAt: now };
      notice = {
        title: `Campaign ${campaign.code} has finished`,
        body: "Your results are in — see what the ads brought in.",
      };
      break;

    case "decline": {
      const reason = text(form.get("declineReason"), 1000);
      if (reason.length < 10) {
        return { ok: false, message: "Tell the seller why, in a sentence or two." };
      }
      to = "declined";
      patch = { declineReason: reason };
      notice = {
        title: `About your ad request ${campaign.code}`,
        body: "Our ads team couldn't take this one on — see why, and what would work instead.",
      };
      break;
    }

    case "note":
      patch = { adminNote: text(form.get("adminNote"), 4000) || null };
      break;
  }

  if (to && !canTransition(campaign.status, to)) {
    return {
      ok: false,
      message: `A ${campaign.status.replace("_", " ")} campaign can't move to ${to.replace("_", " ")}.`,
    };
  }

  const updated = await db
    .update(adCampaigns)
    .set({ ...patch, ...(to ? { status: to } : {}), updatedAt: now })
    .where(and(eq(adCampaigns.id, campaign.id), eq(adCampaigns.status, campaign.status)))
    .returning({ id: adCampaigns.id });
  if (updated.length === 0) {
    return {
      ok: false,
      message: "Someone else just changed this campaign — reload and try again.",
    };
  }

  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: `ads.${intent}`,
    targetType: "ad_campaign",
    targetId: campaign.id,
    payload: {
      code: campaign.code,
      from: campaign.status,
      to: to ?? campaign.status,
    } as Record<string, unknown>,
  });
  if (notice) await notifySeller(campaign, notice.title, notice.body, intent);

  revalidatePath("/admin/ads");
  revalidatePath(`/admin/ads/${campaign.id}`);
  revalidatePath("/seller/ads");
  return { ok: true, message: "Saved." };
}
