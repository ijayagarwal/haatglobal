"use server";

/**
 * Field-rep Server Actions.
 *
 * Reps act on a seller's behalf, but the system is loud about it: every
 * action audit-logs the rep's id + IP + UA + the target seller id. The
 * Aadhaar-OTP path additionally hard-enforces that the phone the OTP goes
 * to is the seller's phone, never the rep's — that constraint is the whole
 * point of having a rep-mode action surface at all.
 */

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireFieldRep } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers, users } from "@/lib/db/schema";
import { kyc } from "@/lib/integrations/kyc";
import { recordSellerEvent } from "@/lib/seller/audit";
import { aadhaarInitSchema } from "@/lib/seller/schemas";
import { repStartOnboardingSchema } from "./schemas";

export type RepActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};

export type RepAadhaarState = {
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

async function reqMeta() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    ua: h.get("user-agent"),
  };
}

// ---------------------------------------------------------------------------
// Start a brand-new onboarding
// ---------------------------------------------------------------------------

/**
 * Create a stub user + sellers row for a new seller the rep is helping. The
 * seller isn't logged in here — the rep enters seed details on their behalf.
 * Later the seller can claim the account (P6 invite flow); for now the row
 * is sufficient for the rep to drive identity verification through.
 *
 * users.id is generated client-side via randomUUID rather than auth.uid,
 * because there's no auth session for this user yet. The schema explicitly
 * has no ORM FK to auth.users (see _shared.ts), so we can do this safely;
 * the deferred auth linkage is tracked at P4.C081.
 */
export async function startRepOnboarding(
  _prev: RepActionState,
  formData: FormData,
): Promise<RepActionState> {
  const rep = await requireFieldRep();

  const str = (k: string): string => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };
  const parsed = repStartOnboardingSchema.safeParse({
    sellerEmail: str("sellerEmail"),
    sellerName: str("sellerName"),
    sellerPhone: str("sellerPhone"),
  });
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }
  const { sellerEmail, sellerName, sellerPhone } = parsed.data;

  // The rep cannot enrol someone whose phone or email matches their own —
  // that's a sign of impersonation. Hard reject + audit.
  if (rep.email && rep.email.toLowerCase() === sellerEmail.toLowerCase()) {
    await recordViolation(rep.id, null, "rep_email_self", {
      attempted: sellerEmail,
    });
    return { ok: false, fieldErrors: { sellerEmail: "Use the seller's email, not your own." } };
  }
  if (rep.phone && rep.phone === sellerPhone) {
    await recordViolation(rep.id, null, "rep_phone_self", {
      attempted: maskPhone(sellerPhone),
    });
    return {
      ok: false,
      fieldErrors: { sellerPhone: "Use the seller's phone — not your own." },
    };
  }

  const userId = randomUUID();
  await db.insert(users).values({
    id: userId,
    type: "seller",
    email: sellerEmail,
    phone: sellerPhone,
    name: sellerName,
  });
  await db.insert(sellers).values({
    userId,
    tier: "new",
    onboardingMethod: "field_rep",
    onboardedByUserId: rep.id,
    businessName: sellerName,
  });

  const [{ id: sellerId }] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, userId))
    .limit(1);

  const meta = await reqMeta();
  await recordSellerEvent({
    actorId: rep.id,
    sellerId,
    action: "seller.rep_onboarding_started",
    ip: meta.ip,
    userAgent: meta.ua,
    payload: { sellerEmail, sellerName, sellerPhone: maskPhone(sellerPhone) },
  });

  redirect(`/field-rep/onboard/${sellerId}`);
}

// ---------------------------------------------------------------------------
// Rep-mode Aadhaar OTP (hard phone-guard)
// ---------------------------------------------------------------------------

/**
 * Identical to startAadhaarVerification (self-onboarding) in user-visible
 * behaviour but with three additional invariants enforced server-side:
 *
 *   1. The rep must own this seller's onboarding (onboardedByUserId match).
 *   2. The phone the OTP is sent to must equal the seller's users.phone.
 *      The rep cannot edit it here — if it ever needs to change, support
 *      does it deliberately and audit-loggedly.
 *   3. That same phone must NOT equal the rep's own users.phone.
 *
 * Any violation is recorded as a `seller.rep_phone_violation` event with
 * the masked attempted phone, so audits surface attempts.
 */
export async function repStartAadhaar(
  sellerId: string,
  _prev: RepAadhaarState,
  formData: FormData,
): Promise<RepAadhaarState> {
  const rep = await requireFieldRep();

  const [seller] = await db
    .select()
    .from(sellers)
    .where(and(eq(sellers.id, sellerId), eq(sellers.onboardedByUserId, rep.id)))
    .limit(1);
  if (!seller) {
    return { ok: false, stage: "request", message: "Seller not found or not yours." };
  }

  const [sellerUser] = await db
    .select({ phone: users.phone })
    .from(users)
    .where(eq(users.id, seller.userId))
    .limit(1);
  const sellerPhone = sellerUser?.phone ?? "";

  const parsed = aadhaarInitSchema.safeParse({
    aadhaar: formData.get("aadhaar"),
    phone: sellerPhone, // locked — ignore form input
  });
  if (!parsed.success) {
    return { ok: false, stage: "request", fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  // Belt-and-suspenders: the rep's phone may match the seller's locked phone
  // through coincidence or seed-time mistake. Either way: hard reject.
  if (rep.phone && rep.phone === sellerPhone) {
    const meta = await reqMeta();
    await recordSellerEvent({
      actorId: rep.id,
      sellerId,
      action: "seller.rep_phone_violation",
      ip: meta.ip,
      userAgent: meta.ua,
      payload: {
        reason: "seller_phone_matches_rep_phone",
        attempted: maskPhone(sellerPhone),
      },
    });
    return {
      ok: false,
      stage: "request",
      message:
        "The seller's phone matches yours. Update the seller's profile through support before continuing.",
    };
  }

  const result = await kyc.identity.initAadhaarOtp(parsed.data);
  if (!result.ok) {
    return { ok: false, stage: "request", message: result.message };
  }

  const meta = await reqMeta();
  await recordSellerEvent({
    actorId: rep.id,
    sellerId,
    action: "seller.rep_aadhaar_otp_sent",
    ip: meta.ip,
    userAgent: meta.ua,
    payload: { refId: result.data.refId, maskedPhone: result.data.maskedPhone },
  });

  return {
    ok: true,
    stage: "otp",
    refId: result.data.refId,
    maskedPhone: result.data.maskedPhone,
    expiresAt: result.data.expiresAt,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function maskPhone(phone: string): string {
  if (!phone) return "";
  return `${"*".repeat(Math.max(0, phone.length - 4))}${phone.slice(-4)}`;
}

async function recordViolation(
  repId: string,
  sellerId: string | null,
  reason: string,
  payload: Record<string, unknown>,
) {
  const meta = await reqMeta();
  await recordSellerEvent({
    actorId: repId,
    sellerId: sellerId ?? repId, // target the rep themselves when there's no seller yet
    action: "seller.rep_phone_violation",
    ip: meta.ip,
    userAgent: meta.ua,
    payload: { reason, ...payload },
  });
}
