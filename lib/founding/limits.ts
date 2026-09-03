/**
 * Field limits for The First Hundred application.
 *
 * One source of truth, read by the Zod schema AND by the form's `maxLength`
 * and character counters. A form that lets someone type 2,500 characters and
 * then rejects the submission at 2,000 has wasted their afternoon, and a
 * counter that disagrees with the validator is worse than no counter.
 *
 * Plain module (no "use server", no "server-only") because both sides import
 * it.
 */

export const LIMITS = {
  fullName: { min: 2, max: 120 },
  email: { max: 200 },
  brandName: { min: 2, max: 120 },
  city: { min: 2, max: 80 },
  state: { min: 2, max: 80 },
  categoryPrimary: { max: 80 },
  yearsMaking: { min: 0, max: 200 },
  teamSize: { min: 1, max: 100_000 },
  website: { max: 200 },
  instagram: { max: 200 },
  otherPlatforms: { max: 300 },
  /**
   * The one answer the review actually turns on. The floor is there because
   * "we make bags" cannot be assessed; the ceiling because a reviewer reading
   * several hundred of these needs them to end.
   */
  productStory: { min: 40, max: 2000 },
  whyHaat: { max: 1000 },
  referralSource: { max: 120 },
} as const;

/** Phone: 10 digits, optionally +91-prefixed. 13 characters covers "+91" + 10. */
export const PHONE_MAX_LENGTH = 13;
