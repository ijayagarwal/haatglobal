/**
 * Auth form schemas (Zod). Shared by Server Actions and client-side validation
 * so the rules live in exactly one place.
 *
 * Password policy per Developer Build Spec §16.1 (Argon2/bcrypt handled by
 * Supabase Auth; we enforce a sane minimum length + composition here).
 */

import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Email is required")
  .email("Enter a valid email address")
  .toLowerCase();

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72, "Password is too long") // bcrypt 72-byte ceiling
  .regex(/[a-z]/, "Include a lowercase letter")
  .regex(/[A-Z]/, "Include an uppercase letter")
  .regex(/[0-9]/, "Include a number");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined));

export const buyerSignupSchema = z.object({
  name: z.string().trim().min(1, "Tell us your name").max(120),
  email: emailSchema,
  password: passwordSchema,
  marketingOptIn: z.boolean().default(false),
  // Individual vs business buyer. Business details below are all optional —
  // we keep signup light and let buyers fill them in later if they skip.
  buyerKind: z.enum(["individual", "business"]).default("individual"),
  businessName: optionalText(160),
  headquartersCountry: optionalText(80),
  registrationNumber: optionalText(80),
  website: optionalText(200),
  businessEmail: optionalText(160),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password"),
});

export const magicLinkSchema = z.object({
  email: emailSchema,
});

export type BuyerSignupInput = z.infer<typeof buyerSignupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type MagicLinkInput = z.infer<typeof magicLinkSchema>;

/** Shape returned by auth Server Actions to the client form. */
export type AuthActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Set when a signup attempt used an email that already has an account, so
   *  the form can steer the buyer to sign in instead of showing a raw error. */
  alreadyRegistered?: boolean;
};
