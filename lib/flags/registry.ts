/**
 * Pure feature-flag registry — Plan P6.C074.
 *
 * No env import here so tests don't have to seed the full
 * environment. The env-bound consumer lives in
 * `lib/flags/index.ts`.
 */

export type FeatureFlagDefinition = {
  /** Env-var key. Convention: FF_<scope>_<feature>. */
  key: string;
  /** Operator-facing description shown in audit + war-room copy. */
  description: string;
};

/**
 * Read an env value into a boolean. Returns `true` when unset
 * (default-on). The gate exists to TURN OFF in incidents — a
 * typo must not silently disable a feature, so anything that
 * isn't a canonical off value is treated as on.
 */
export function readFlag(value: string | undefined): boolean {
  if (value === undefined) return true;
  const v = value.trim().toLowerCase();
  if (v === "false" || v === "0" || v === "off") return false;
  return true;
}

/**
 * Canonical flag registry. Add new flags here so they show up
 * in the admin `/admin/flags` view (BACKLOG) + the audit doc.
 */
export const FLAGS = {
  CHECKOUT_ENABLED: {
    key: "FF_CHECKOUT_ENABLED",
    description: "Buyer checkout. Disable in an incident to prevent new orders while we recover.",
  },
  AI_LISTING_QUICK: {
    key: "FF_AI_LISTING_QUICK",
    description:
      "AI Listing Creator (Quick path). Disable to force sellers to the manual form during an Anthropic outage.",
  },
  RFQ_SUBMISSION: {
    key: "FF_RFQ_SUBMISSION",
    description: "B2B RFQ submission. Disable during the matcher migration window.",
  },
  WISHLIST: {
    key: "FF_WISHLIST",
    description:
      "Buyer wishlist. Disable if the heart-icon component regresses + we need a clean-rollback.",
  },
  CONSENT_BANNER: {
    key: "FF_CONSENT_BANNER",
    description:
      "Cookie consent banner. Disable for screenshot testing or to verify the unprompted-default flow.",
  },
  PWA_INSTALL_PROMPT: {
    key: "FF_PWA_INSTALL_PROMPT",
    description: "Android Chrome A2HS prompt. Disable to test the no-prompt experience.",
  },
} as const satisfies Record<string, FeatureFlagDefinition>;

export type FlagKey = keyof typeof FLAGS;
