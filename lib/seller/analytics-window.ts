/**
 * Pure seller-analytics window helpers — Plan P5.C072.
 *
 * The analytics page renders four window choices: 7d / 30d / 90d /
 * custom. Helpers here parse a URL query and return the resolved
 * [start, end] timestamps so the server queries take real Dates,
 * not strings.
 *
 * Defaults to 30d. Out-of-bounds or malformed custom ranges fall
 * back to 30d rather than rendering an error — the analytics
 * surface should never fail open.
 */

export const ANALYTICS_WINDOW_KEYS = ["7d", "30d", "90d", "custom"] as const;
export type AnalyticsWindowKey = (typeof ANALYTICS_WINDOW_KEYS)[number];

const DAY_MS = 24 * 60 * 60 * 1000;
const FALLBACK_DAYS = 30;
/** Hard ceiling on custom-window length so the queries stay cheap. */
export const MAX_CUSTOM_DAYS = 365;

export type AnalyticsWindow = {
  key: AnalyticsWindowKey;
  start: Date;
  end: Date;
  /** Label used in the UI dropdown / "showing last 30 days" copy. */
  label: string;
};

/**
 * Parse the analytics URL params into a resolved window. Pure —
 * the caller (server component) reads searchParams + passes here.
 */
export function parseAnalyticsWindow(
  raw: Partial<{ window: string; from: string; to: string }>,
  now: Date = new Date(),
): AnalyticsWindow {
  const key = isWindowKey(raw.window) ? raw.window : "30d";

  if (key === "custom") {
    const start = parseIsoDate(raw.from);
    const end = parseIsoDate(raw.to);
    if (start && end && start <= end) {
      const spanDays = Math.ceil((end.getTime() - start.getTime()) / DAY_MS);
      if (spanDays >= 1 && spanDays <= MAX_CUSTOM_DAYS) {
        return {
          key: "custom",
          start,
          end,
          label: `${spanDays} day${spanDays === 1 ? "" : "s"}`,
        };
      }
    }
    // Bad custom range → fallback to 30d.
    return windowFromDays(FALLBACK_DAYS, now, "30d");
  }

  const days = key === "7d" ? 7 : key === "90d" ? 90 : 30;
  return windowFromDays(days, now, key);
}

/**
 * Format the window's start as YYYY-MM-DD for the UI's "from" input.
 */
export function formatWindowDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function windowFromDays(days: number, now: Date, key: AnalyticsWindowKey): AnalyticsWindow {
  const start = new Date(now.getTime() - days * DAY_MS);
  return {
    key,
    start,
    end: now,
    label: `Last ${days} days`,
  };
}

function isWindowKey(s: string | undefined): s is AnalyticsWindowKey {
  return ANALYTICS_WINDOW_KEYS.includes(s as AnalyticsWindowKey);
}

function parseIsoDate(s: string | undefined): Date | null {
  if (!s) return null;
  // Expect YYYY-MM-DD; allow YYYY-MM-DDTHH:mm:ss too.
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}
