import type { AdChannel } from "@/lib/ads/rules";
import type { AdCampaignGoal, AdCampaignStatus } from "@/lib/db/schema/ad-campaigns";
import { t } from "@/lib/i18n/t";

export function goalLabel(goal: AdCampaignGoal): string {
  switch (goal) {
    case "sales":
      return t("ads.goalSales");
    case "festive":
      return t("ads.goalFestive");
    case "new_market":
      return t("ads.goalNewMarket");
    case "visibility":
      return t("ads.goalVisibility");
    case "launch":
      return t("ads.goalLaunch");
  }
}

export function goalHint(goal: AdCampaignGoal): string {
  switch (goal) {
    case "sales":
      return t("ads.goalSalesHint");
    case "festive":
      return t("ads.goalFestiveHint");
    case "new_market":
      return t("ads.goalNewMarketHint");
    case "visibility":
      return t("ads.goalVisibilityHint");
    case "launch":
      return t("ads.goalLaunchHint");
  }
}

export function channelLabel(channel: AdChannel): string {
  switch (channel) {
    case "meta":
      return t("ads.channelMeta");
    case "google":
      return t("ads.channelGoogle");
    case "pinterest":
      return t("ads.channelPinterest");
    case "youtube":
      return t("ads.channelYoutube");
    case "creators":
      return t("ads.channelCreators");
    case "haat":
      return t("ads.channelHaat");
  }
}

export function statusLabel(status: AdCampaignStatus): string {
  switch (status) {
    case "requested":
      return t("ads.statusRequested");
    case "in_review":
      return t("ads.statusInReview");
    case "proposed":
      return t("ads.statusProposed");
    case "approved":
      return t("ads.statusApproved");
    case "live":
      return t("ads.statusLive");
    case "completed":
      return t("ads.statusCompleted");
    case "declined":
      return t("ads.statusDeclined");
    case "cancelled":
      return t("ads.statusCancelled");
  }
}

/** Pill colours by status — calm by default, sage when running, madder when it needs the seller. */
export function statusTone(status: AdCampaignStatus): string {
  switch (status) {
    case "proposed":
      return "border-madder/40 bg-madder-l text-madder";
    case "live":
      return "border-sage/40 bg-sage-l text-sage";
    case "completed":
      return "border-indigo/30 bg-indigo-l text-indigo";
    case "declined":
    case "cancelled":
      return "border-mist bg-bone-d text-stone";
    default:
      return "border-mist bg-paper text-ink";
  }
}
