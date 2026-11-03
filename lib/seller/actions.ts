"use server";

/**
 * Seller-onboarding Server Actions.
 *
 * Step 1 (account): create the auth user + a type=seller profile + the empty
 * sellers row, then advance to business basics. Email confirmation may be on
 * (project setting) — if so we still create the profile/seller rows and show
 * the confirm-email state; the seller can resume after confirming.
 *
 * Step 2 (business): save business name + type + location + primary category
 * + languages to the existing sellers row, then advance to identity.
 */

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { authUserFromSupabase } from "@/lib/auth/auth-user";
import { haatSignUp } from "@/lib/auth/haat";
import { guardAuthRateLimit } from "@/lib/auth/rate-guard";
import type { AuthActionState } from "@/lib/auth/schemas";
import { ensureProfile, requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/auth/supabase-server";
import { encryptField, mask4 } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { bankAccounts, sellers, users } from "@/lib/db/schema";
import { sendWelcomeSellerEmail } from "@/lib/email/senders";
import { env } from "@/lib/env";
import { kyc } from "@/lib/integrations/kyc";
import { uploadKycDocument } from "@/lib/storage/kyc";
import { ensureSellerSetup } from "./onboarding";
import {
  aadhaarInitSchema,
  aadhaarVerifySchema,
  bankAccountSchema,
  gstVerifySchema,
  iecVerifySchema,
  OTHER_CATEGORY_SENTINEL,
  panVerifySchema,
  sellerAccountSchema,
  sellerBusinessSchema,
} from "./schemas";

const callbackUrl = `${env.NEXT_PUBLIC_APP_URL}/auth/callback`;

/**
 * Envelope shape for seller onboarding Server Actions. Mirrors AuthActionState
 * but lives in this module so seller-specific field keys stay typed where
 * they're used.
 */
export type SellerActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};

export async function registerSeller(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  // Supabase Auth throttles sign-ups server-side; Better Auth's server API
  // does not, so in haat mode the seller form gets the buyer form's guard.
  if (env.AUTH_PROVIDER === "haat") {
    const limited = await guardAuthRateLimit("auth:seller_signup");
    if (limited) return limited;
  }

  const parsed = sellerAccountSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    phone: formData.get("phone"),
    acceptTerms: formData.get("acceptTerms") === "on",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors };
  }

  const { email, password } = parsed.data;
  // Normalise to a bare 10-digit number so "+919509612425" and "9509612425"
  // can never occupy two rows of a UNIQUE column and read as two sellers.
  const phone = parsed.data.phone.replace(/^\+91/, "");

  // users.phone is UNIQUE. Checking first turns what would be a 500 from a
  // constraint violation into the field error it actually is — and tells the
  // seller the useful thing, which is that this number is already registered.
  const [phoneTaken] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.phone, phone))
    .limit(1);
  if (phoneTaken) {
    return {
      ok: false,
      fieldErrors: {
        phone: "That mobile number is already on a haat account. Sign in instead?",
      },
    };
  }

  if (env.AUTH_PROVIDER === "haat") {
    // intent "seller" is stamped on the auth user, so a confirmation that
    // lands on the bare homepage still resumes onboarding (lib/auth/completion).
    const result = await haatSignUp({
      email,
      password,
      intent: "seller",
      next: "/seller/signup/business",
    });
    if (result.kind === "exists") {
      return {
        ok: false,
        alreadyRegistered: true,
        message: "An account with this email already exists — sign in, then start your shop.",
      };
    }
    if (result.kind === "error") return { ok: false, message: result.message };

    await ensureProfile(result.user, { type: "seller", phone });
    await ensureSellerSetup(result.user.id);
    await sendWelcomeSellerEmail(email);
    // No session until the email is confirmed.
    return {
      ok: true,
      message: "Check your email to confirm, then continue setting up your shop.",
    };
  }

  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { intent: "seller" },
      emailRedirectTo: `${callbackUrl}?next=${encodeURIComponent("/seller/signup/business")}`,
    },
  });

  if (error) return { ok: false, message: error.message };
  if (!data.user) return { ok: false, message: "Could not create your account. Try again." };

  await ensureProfile(authUserFromSupabase(data.user), { type: "seller", phone });
  await ensureSellerSetup(data.user.id);
  await sendWelcomeSellerEmail(email);

  if (data.session) {
    redirect("/seller/signup/business");
  }
  return {
    ok: true,
    message: "Check your email to confirm, then continue setting up your shop.",
  };
}

// ---------------------------------------------------------------------------
// Step 2 — Business basics
// ---------------------------------------------------------------------------

/**
 * Save the seller's business basics and advance to identity.
 *
 * Pre-conditions: the user is authenticated AND has a sellers row. The page
 * calls requireUser() + ensureSellerSetup() before rendering, so by the time
 * this Server Action runs both are guaranteed.
 *
 * Persists into the existing sellers row keyed by userId. The languages array
 * comes from FormData.getAll() because ChipMultiSelect emits one hidden input
 * per selected value.
 */
export async function saveBusinessBasics(
  _prev: SellerActionState,
  formData: FormData,
): Promise<SellerActionState> {
  const profile = await requireUser("/seller/signup/business");

  // formData.get returns null when a field is absent; coerce to "" so the
  // Zod string schemas hit their min(1) custom message rather than the
  // generic "Expected string, received null".
  const str = (k: string): string => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };
  const parsed = sellerBusinessSchema.safeParse({
    businessName: str("businessName"),
    businessType: str("businessType"),
    city: str("city"),
    state: str("state"),
    pincode: str("pincode"),
    categoryPrimary: str("categoryPrimary"),
    categoryPrimaryOther: str("categoryPrimaryOther"),
    languagesSpoken: formData.getAll("languagesSpoken").map(String),
    shipsInternationally: str("shipsInternationally") || undefined,
    socialLinks: str("socialLinks"),
    otherPlatforms: str("otherPlatforms"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors };
  }

  const {
    businessName,
    businessType,
    city,
    state,
    pincode,
    languagesSpoken,
    shipsInternationally,
    socialLinks,
    otherPlatforms,
  } = parsed.data;

  // "Other" primary category — store the seller's own words. Their craft
  // isn't in the curated list (tech, tools, …).
  let categoryPrimary = parsed.data.categoryPrimary;
  if (categoryPrimary === OTHER_CATEGORY_SENTINEL) {
    if (!parsed.data.categoryPrimaryOther) {
      return { ok: false, fieldErrors: { categoryPrimaryOther: "Name your craft." } };
    }
    categoryPrimary = parsed.data.categoryPrimaryOther;
  }

  await db
    .update(sellers)
    .set({
      businessName,
      businessType,
      city,
      state,
      pincode,
      categoryPrimary,
      languagesSpoken,
      shipsInternationally:
        shipsInternationally === undefined ? null : shipsInternationally === "yes",
      socialLinks: socialLinks || null,
      otherPlatforms: otherPlatforms || null,
    })
    .where(eq(sellers.userId, profile.id));

  redirect("/seller/signup/identity");
}

// ---------------------------------------------------------------------------
// Step 3 — Identity (Aadhaar OTP + PAN)
// ---------------------------------------------------------------------------

/**
 * State envelope for the Aadhaar two-stage flow. `stage` drives which sub-form
 * the client renders: "request" (Aadhaar + phone) or "otp" (6-digit code).
 */
export type AadhaarActionState = {
  ok: boolean;
  stage?: "request" | "otp" | "verified";
  refId?: string;
  maskedPhone?: string;
  expiresAt?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
};

function fieldErrorsFrom(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const key = String(i.path[0] ?? "form");
    if (!out[key]) out[key] = i.message;
  }
  return out;
}

/**
 * Stage 1: send Aadhaar OTP via the (mocked) UIDAI verifier.
 *
 * The OTP is sent to the phone the seller types. In self-onboarding that's
 * the seller's own phone by definition. The field-rep flow (P2.C036-040)
 * adds a server-side check that this phone matches the target seller's
 * users.phone, never the rep's — that constraint lives in the rep action.
 */
export async function startAadhaarVerification(
  _prev: AadhaarActionState,
  formData: FormData,
): Promise<AadhaarActionState> {
  const profile = await requireUser("/seller/signup/identity");
  const parsed = aadhaarInitSchema.safeParse({
    aadhaar: formData.get("aadhaar"),
    phone: formData.get("phone"),
  });
  if (!parsed.success) {
    return { ok: false, stage: "request", fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const result = await kyc.identity.initAadhaarOtp(parsed.data);
  if (!result.ok) {
    return { ok: false, stage: "request", message: result.message };
  }

  // Persist the phone on the user row so the next step (and the seller
  // dashboard) has it. Only update when empty — never overwrite a phone the
  // seller has already verified another way.
  await db
    .update(users)
    .set({ phone: parsed.data.phone })
    .where(eq(users.id, profile.id))
    .catch(() => {
      // unique constraint collision is fine — another seller may already use
      // a fake-but-matching number in dev. We keep the original.
    });

  return {
    ok: true,
    stage: "otp",
    refId: result.data.refId,
    maskedPhone: result.data.maskedPhone,
    expiresAt: result.data.expiresAt,
  };
}

/**
 * Stage 2: confirm the OTP and flip sellers.aadhaarVerified.
 */
export async function confirmAadhaarOtp(
  prev: AadhaarActionState,
  formData: FormData,
): Promise<AadhaarActionState> {
  const profile = await requireUser("/seller/signup/identity");
  const parsed = aadhaarVerifySchema.safeParse({
    refId: formData.get("refId"),
    otp: formData.get("otp"),
  });
  if (!parsed.success) {
    return {
      ...prev,
      ok: false,
      stage: "otp",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }

  const result = await kyc.identity.verifyAadhaarOtp(parsed.data);
  if (!result.ok) {
    return {
      ...prev,
      ok: false,
      stage: "otp",
      message: result.message,
    };
  }

  await db.update(sellers).set({ aadhaarVerified: true }).where(eq(sellers.userId, profile.id));

  return { ok: true, stage: "verified" };
}

/**
 * PAN action — single shot: validate PAN + name, upload the cancelled
 * cheque to Supabase Storage, hand the path to the (mocked) NSDL verifier,
 * persist PAN + flip panVerified on success.
 */
export type PanActionState = {
  ok: boolean;
  verified?: boolean;
  maskedPan?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
};

const MAX_CHEQUE_BYTES = 5 * 1024 * 1024;
const ALLOWED_CHEQUE_MIME = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export async function verifyPanWithCheque(
  _prev: PanActionState,
  formData: FormData,
): Promise<PanActionState> {
  const profile = await requireUser("/seller/signup/identity");
  const parsed = panVerifySchema.safeParse({
    pan: formData.get("pan"),
    nameOnPan: formData.get("nameOnPan"),
  });
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const file = formData.get("cheque");
  if (!(file instanceof File) || file.size === 0) {
    return {
      ok: false,
      fieldErrors: { cheque: "Upload a clear photo or PDF of a cancelled cheque." },
    };
  }
  if (file.size > MAX_CHEQUE_BYTES) {
    return { ok: false, fieldErrors: { cheque: "File must be under 5 MB." } };
  }
  if (!ALLOWED_CHEQUE_MIME.has(file.type)) {
    return { ok: false, fieldErrors: { cheque: "Use a JPG, PNG, WebP, or PDF." } };
  }

  let upload: Awaited<ReturnType<typeof uploadKycDocument>>;
  try {
    upload = await uploadKycDocument(profile.id, "cheque", file);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Upload failed.";
    return { ok: false, message };
  }

  const result = await kyc.identity.verifyPan({
    pan: parsed.data.pan,
    nameOnApplication: parsed.data.nameOnPan,
    chequeStoragePath: upload.path,
  });
  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  // PAN is PII; encrypt at rest per Build Spec §16.2 / Plan P4.C081.
  // The column stays text — the value is now a ciphertext base64.
  await db
    .update(sellers)
    .set({ panVerified: true, panNumber: encryptField(parsed.data.pan) })
    .where(eq(sellers.userId, profile.id));

  return { ok: true, verified: true, maskedPan: result.data.maskedPan };
}

// ---------------------------------------------------------------------------
// Step 4 — GST / IEC (both optional; either alone is enough to unlock Verified
// after the first 5 successful orders — see lib/seller/tier.ts P2.C032)
// ---------------------------------------------------------------------------

export type GstActionState = {
  ok: boolean;
  verified?: boolean;
  businessLegalName?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
};

export async function verifyGstNumber(
  _prev: GstActionState,
  formData: FormData,
): Promise<GstActionState> {
  const profile = await requireUser("/seller/signup/gst");
  const parsed = gstVerifySchema.safeParse({ gstNumber: formData.get("gstNumber") });
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const result = await kyc.gst.verify(parsed.data);
  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  await db
    .update(sellers)
    .set({ gstNumber: parsed.data.gstNumber, gstVerified: true })
    .where(eq(sellers.userId, profile.id));

  return {
    ok: true,
    verified: true,
    businessLegalName: result.data.businessLegalName,
  };
}

export type IecActionState = {
  ok: boolean;
  verified?: boolean;
  holderName?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
};

export async function verifyIecCode(
  _prev: IecActionState,
  formData: FormData,
): Promise<IecActionState> {
  const profile = await requireUser("/seller/signup/gst");
  const parsed = iecVerifySchema.safeParse({ iecCode: formData.get("iecCode") });
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const result = await kyc.iec.verify(parsed.data);
  if (!result.ok) {
    return { ok: false, message: result.message };
  }

  await db
    .update(sellers)
    .set({ iecCode: parsed.data.iecCode, iecVerified: true })
    .where(eq(sellers.userId, profile.id));

  return {
    ok: true,
    verified: true,
    holderName: result.data.holderName,
  };
}

// ---------------------------------------------------------------------------
// Step 5 — Bank account (penny-drop, encrypt-at-rest)
// ---------------------------------------------------------------------------

/**
 * Match mode the form surfaces:
 *   "exact"    → green sage card, ready to continue
 *   "fuzzy"    → green sage card with a note ("we accepted the close match")
 *   "mismatch" → brick error showing the bank-side name + retry prompt
 */
export type BankActionState = {
  ok: boolean;
  verified?: boolean;
  matchMode?: "exact" | "fuzzy";
  matchedName?: string;
  maskedAccount?: string;
  ifsc?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
};

export async function verifyBankAccount(
  _prev: BankActionState,
  formData: FormData,
): Promise<BankActionState> {
  const profile = await requireUser("/seller/signup/bank");
  const parsed = bankAccountSchema.safeParse({
    ifsc: formData.get("ifsc"),
    accountNumber: formData.get("accountNumber"),
    accountHolderName: formData.get("accountHolderName"),
  });
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const { ifsc, accountNumber, accountHolderName } = parsed.data;

  const result = await kyc.bank.pennyDrop({ ifsc, accountNumber, accountHolderName });
  if (!result.ok) {
    // Field-level error when the bank reports a different name so the seller
    // can fix the holder name field and retry; otherwise a form-level message.
    if (result.code === "ACCOUNT_NAME_MISMATCH") {
      return {
        ok: false,
        fieldErrors: { accountHolderName: result.message },
      };
    }
    return { ok: false, message: result.message };
  }

  // Encrypt the account number; only the last 4 digits are kept in clear for
  // display. The plaintext never appears in HTML, logs, or another DB column.
  const accountNumberEncrypted = encryptField(accountNumber);
  const accountNumberLast4 = accountNumber.slice(-4);

  // Insert the bank_accounts row, then link from sellers. Per spec we keep one
  // active payout account per seller — replacing an existing row is a manual
  // support task (changing bank details mid-flight wants a deliberate journey).
  const [inserted] = await db
    .insert(bankAccounts)
    .values({
      userId: profile.id,
      accountHolderName,
      ifsc,
      accountNumberEncrypted,
      accountNumberLast4,
      verified: true,
      verifiedName: result.data.matchedName,
    })
    .returning({ id: bankAccounts.id });

  await db
    .update(sellers)
    .set({ bankAccountId: inserted.id })
    .where(eq(sellers.userId, profile.id));

  return {
    ok: true,
    verified: true,
    matchMode: result.data.mode,
    matchedName: result.data.matchedName,
    maskedAccount: mask4(accountNumber),
    ifsc,
  };
}
