/**
 * Seller-onboarding form schemas (Zod).
 *
 * Each step has a schema; Server Actions safeParse against it and surface
 * field-level errors back to the form via the useActionState envelope.
 */

import { z } from "zod";
import { emailSchema, passwordSchema } from "@/lib/auth/schemas";

// ---------------------------------------------------------------------------
// Step 1 — Account
// ---------------------------------------------------------------------------

export const sellerAccountSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  acceptTerms: z.literal(true, {
    message: "Please accept the Seller Terms to continue",
  }),
});
export type SellerAccountInput = z.infer<typeof sellerAccountSchema>;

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

export const sellerBusinessSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(2, "Business name is required")
    .max(120, "Keep the business name under 120 characters"),
  businessType: businessTypeSchema,
  city: z.string().trim().min(2, "City is required").max(80),
  state: z.string().trim().min(2, "State is required").max(80),
  pincode: pincodeSchema,
  categoryPrimary: z.string().trim().min(1, "Choose your primary category"),
  languagesSpoken: z
    .array(z.string().trim().min(2).max(8))
    .min(1, "Pick at least one language you speak"),
});
export type SellerBusinessInput = z.infer<typeof sellerBusinessSchema>;
