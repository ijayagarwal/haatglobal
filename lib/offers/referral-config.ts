/**
 * Referral programme terms.
 *
 * Pure config so the reward is stated in exactly one place — the issuing
 * action, the /account/referrals copy, and any future admin display all read
 * the same numbers, and changing the offer is a one-line edit rather than a
 * hunt through three files for a hardcoded "10%".
 *
 * Kept off "use server" so client components can render the terms.
 */

export const REFERRAL_REWARD = {
  kind: "percent" as const,
  /** Whole percent off the referrer's next order. */
  value: 10,
  /** Ceiling in minor units, so a large basket can't run away with it. */
  maxDiscountMinor: 5_000,
  validForDays: 90,
};

/** What the invited friend gets — the code an admin keeps live for signups. */
export const REFERRAL_WELCOME_CODE = "WELCOME10";

/** Query param + cookie name carrying an invite through signup. */
export const REFERRAL_PARAM = "ref";
export const REFERRAL_COOKIE = "haat_ref";
/** Long enough to survive a browse-then-decide, short enough to expire. */
export const REFERRAL_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
