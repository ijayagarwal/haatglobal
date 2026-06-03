/**
 * Pure A2HS gating logic — Plan P6.C039.
 *
 * The PwaInstallPrompt component routes the (session count,
 * dismissed timestamp, now) tuple through this pure function to
 * decide whether to surface the install prompt. Lifting the
 * decision out of the component lets the boundary tests pin the
 * intent without needing a JSDOM `beforeinstallprompt` shim.
 *
 * The rule: prompt when the visitor has had at least two
 * sessions AND has not dismissed within DISMISS_TTL_DAYS.
 */

export const MIN_SESSIONS_FOR_PROMPT = 2;
export const DISMISS_TTL_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type InstallPromptState = {
  sessionCount: number;
  /** ms-since-epoch of the last "Not now" dismiss, or null. */
  dismissedAt: number | null;
};

export function shouldShowInstallPrompt(
  state: InstallPromptState,
  now: number = Date.now(),
): boolean {
  if (state.sessionCount < MIN_SESSIONS_FOR_PROMPT) return false;
  if (state.dismissedAt === null) return true;
  const elapsed = now - state.dismissedAt;
  return elapsed >= DISMISS_TTL_DAYS * DAY_MS;
}
