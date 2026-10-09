/**
 * Seller-onboarding form schemas (Zod).
 *
 * Each step has a schema; Server Actions safeParse against it and surface
 * field-level errors back to the form via the useActionState envelope.
 */

import { z } from "zod";
import { emailSchema, passwordSchema } from "@/lib/auth/schemas";
import { normalizeIndianState } from "@/lib/geo/india-states";

// ---------------------------------------------------------------------------
// Step 4 — GST / IEC (optional)
// ---------------------------------------------------------------------------

// GSTIN format: 2-digit state + 10-char PAN + 1-char entity (1-9 or A-Z) +
// literal 'Z' + 1-char check (0-9 or A-Z). 15 chars total.
export const gstSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
    "GSTIN format is 2-digit state + 10-char PAN + entity + Z + check",
  );

export const gstVerifySchema = z.object({
  gstNumber: gstSchema,
});
export type GstVerifyInput = z.infer<typeof gstVerifySchema>;

// IEC — 10 characters issued by DGFT. Two formats are in circulation and both
// are valid:
//
//   • PAN-based (AAAAA1234A) — since DGFT aligned IEC with PAN, a code issued
//     today IS the holder's PAN. This is what a seller registering now has,
//     and it was being rejected outright.
//   • Legacy numeric (1234567890) — issued before the alignment. Still on real
//     export paperwork, so still accepted.
//
// Uppercased before matching: a seller who types their PAN in lower case has
// entered a correct IEC and must not be told they haven't.
export const iecSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^(?:[A-Z]{5}[0-9]{4}[A-Z]|[0-9]{10})$/,
    "IEC is 10 characters — usually your PAN (AAAAA1234A), or 10 digits if issued before 2016",
  );

export const iecVerifySchema = z.object({
  iecCode: iecSchema,
});
export type IecVerifyInput = z.infer<typeof iecVerifySchema>;

// ---------------------------------------------------------------------------
// Step 5 — Bank account (penny-drop)
// ---------------------------------------------------------------------------

// IFSC: 4 letters + '0' + 6 alphanumerics. Mirrors the CHECK constraint on
// bank_accounts.
export const ifscSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "IFSC is 4 letters + 0 + 6 alphanumerics");

// Indian bank account numbers range 9–18 digits depending on the bank.
export const bankAccountNumberSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{9,18}$/, "Account number is 9 to 18 digits");

export const bankAccountSchema = z.object({
  ifsc: ifscSchema,
  accountNumber: bankAccountNumberSchema,
  accountHolderName: z.string().trim().min(2, "Account holder name is required").max(120),
});
export type BankAccountInput = z.infer<typeof bankAccountSchema>;

// ---------------------------------------------------------------------------
// Story (public artisan page) — settings/story
// ---------------------------------------------------------------------------

export const storyDetailsSchema = z.object({
  craft: z.string().trim().max(120).optional().default(""),
  bio: z.string().trim().max(2000, "Keep the bio under 2000 characters").optional().default(""),
  originStory: z
    .string()
    .trim()
    .max(4000, "Keep the origin story under 4000 characters")
    .optional()
    .default(""),
  languagesSpoken: z.array(z.string().trim().min(2).max(8)).default([]),
});
export type StoryDetailsInput = z.infer<typeof storyDetailsSchema>;

// ---------------------------------------------------------------------------
// Step 2 — Business basics
// ---------------------------------------------------------------------------

// Matches the businessTypeEnum in lib/db/schema/_shared.ts.
export const BUSINESS_TYPES = [
  { value: "individual", label: "Individual maker" },
  { value: "proprietorship", label: "Sole proprietorship" },
  { value: "partnership", label: "Partnership" },
  { value: "llp", label: "LLP" },
  { value: "pvt_ltd", label: "Private Limited" },
] as const;

export const SELLER_LANGUAGES = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "ta", label: "Tamil" },
  { value: "bn", label: "Bengali" },
  { value: "te", label: "Telugu" },
  { value: "mr", label: "Marathi" },
  { value: "gu", label: "Gujarati" },
  { value: "pa", label: "Punjabi" },
  { value: "kn", label: "Kannada" },
  { value: "ml", label: "Malayalam" },
  { value: "ur", label: "Urdu" },
  { value: "or", label: "Odia" },
  { value: "as", label: "Assamese" },
] as const;

export const businessTypeSchema = z.enum([
  "individual",
  "proprietorship",
  "partnership",
  "llp",
  "pvt_ltd",
]);

export const pincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{5}$/, "Enter a valid 6-digit pincode");

// ---------------------------------------------------------------------------
// Step 3 — Identity (Aadhaar OTP / PAN + cheque)
// ---------------------------------------------------------------------------

export const aadhaarSchema = z
  .string()
  .trim()
  .regex(/^[2-9][0-9]{11}$/, "Enter your 12-digit Aadhaar (no spaces)");

// E.164-ish for India: optional +91, then 10 digits starting 6/7/8/9.
export const indianPhoneSchema = z
  .string()
  .trim()
  .regex(/^(\+91)?[6-9][0-9]{9}$/, "Enter your 10-digit mobile (starts 6/7/8/9)");

export const otpSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{6}$/, "Enter the 6-digit code from the SMS");

export const panSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, "PAN format is five letters, four digits, one letter");

// ---------------------------------------------------------------------------
// Step 1 — Account
//
// Out of step order in this file on purpose: it reads indianPhoneSchema from
// the identity section above, which has to be evaluated first.
// ---------------------------------------------------------------------------

export const sellerAccountSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  /**
   * Required. Every operational conversation with a seller — a stuck
   * shipment, a failed payout, a KYC document that will not read — happens
   * by phone, and collecting it three steps later (or not at all, if they
   * dropped out of the Aadhaar path) meant support had no way to reach the
   * people who most needed reaching.
   */
  phone: indianPhoneSchema,
  acceptTerms: z.literal(true, {
    message: "Please accept the Seller Terms to continue",
  }),
});
export type SellerAccountInput = z.infer<typeof sellerAccountSchema>;

export const aadhaarInitSchema = z.object({
  aadhaar: aadhaarSchema,
  phone: indianPhoneSchema,
});
export type AadhaarInitInput = z.infer<typeof aadhaarInitSchema>;

export const aadhaarVerifySchema = z.object({
  refId: z.string().min(1, "Missing OTP reference. Start again."),
  otp: otpSchema,
});
export type AadhaarVerifyInput = z.infer<typeof aadhaarVerifySchema>;

export const panVerifySchema = z.object({
  pan: panSchema,
  nameOnPan: z.string().trim().min(2, "Name on PAN is required").max(120),
});
export type PanVerifyInput = z.infer<typeof panVerifySchema>;

// ---------------------------------------------------------------------------
// Step 2 — Business basics
// ---------------------------------------------------------------------------

/** Sentinel for the "Other — not listed" tile in the onboarding category
 *  grid. When chosen, categoryPrimaryOther carries the free-text craft. */
export const OTHER_CATEGORY_SENTINEL = "__other__";

export const sellerBusinessSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(2, "Business name is required")
    .max(120, "Keep the business name under 120 characters"),
  businessType: businessTypeSchema,
  city: z.string().trim().min(2, "City is required").max(80),
  // Stored by its canonical name when recognised ("RJ", "rajasthan" →
  // "Rajasthan") so buyers' "Made in" filter groups makers correctly.
  state: z
    .string()
    .trim()
    .min(2, "State is required")
    .max(80)
    .transform((v) => normalizeIndianState(v)?.name ?? v),
  pincode: pincodeSchema,
  categoryPrimary: z.string().trim().min(1, "Choose your primary category"),
  categoryPrimaryOther: z.string().trim().max(60).optional().default(""),
  languagesSpoken: z
    .array(z.string().trim().min(2).max(8))
    .min(1, "Pick at least one language you speak"),
  // Reach / online presence — all optional, so they never block onboarding.
  shipsInternationally: z.enum(["yes", "no"]).optional(),
  socialLinks: z.string().trim().max(500).optional().default(""),
  otherPlatforms: z.string().trim().max(500).optional().default(""),
});
export type SellerBusinessInput = z.infer<typeof sellerBusinessSchema>;
