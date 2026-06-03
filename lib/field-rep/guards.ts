/**
 * Pure rep-impersonation guards — Plan P6.C014.
 *
 * The field-rep tool's hard rule (AGENTS.md item 9, Build Spec
 * §7.3): Aadhaar OTP is sent to the seller's phone, never the
 * rep's. The same intent applies to start-of-onboarding seed
 * details — a rep cannot enrol themselves under a seller skin.
 *
 * Extracted into a pure module so the adversarial cases (email
 * casing, whitespace, partial overlaps) can be exhaustively
 * pinned without dragging in db / kyc / headers.
 */

export type RepIdentity = {
  email: string | null;
  phone: string | null;
};

export type SellerSeed = {
  email: string;
  phone: string;
};

export type ImpersonationReason =
  | "rep_email_self"
  | "rep_phone_self"
  | "seller_phone_matches_rep_phone";

export type GuardResult =
  | { ok: true }
  | { ok: false; reason: ImpersonationReason; field: "email" | "phone" };

/**
 * Guard the start-of-onboarding seed. Returns the first failure
 * found in field order (email, then phone) so the form can flag
 * the right input without a second round-trip.
 *
 * Normalisation: emails are case-insensitive + whitespace-stripped
 * (real-world: a rep typing their own gmail with a leading space).
 * Phones compare exact-equal after a `\s|-` strip — Indian phone
 * inputs frequently arrive with spaces or hyphens.
 */
export function guardRepOnboardingSeed(rep: RepIdentity, seller: SellerSeed): GuardResult {
  if (rep.email && normalizeEmail(rep.email) === normalizeEmail(seller.email)) {
    return { ok: false, reason: "rep_email_self", field: "email" };
  }
  if (rep.phone && normalizePhone(rep.phone) === normalizePhone(seller.phone)) {
    return { ok: false, reason: "rep_phone_self", field: "phone" };
  }
  return { ok: true };
}

/**
 * Guard the Aadhaar OTP send. Called server-side just before the
 * KYC SDK call — the seller's locked phone (from users.phone) is
 * compared against the rep's phone. A match means the OTP would
 * land on the rep's device, which is the exact failure mode the
 * field-rep workflow exists to prevent.
 */
export function guardRepAadhaarPhone(rep: RepIdentity, sellerPhone: string): GuardResult {
  if (rep.phone && normalizePhone(rep.phone) === normalizePhone(sellerPhone)) {
    return { ok: false, reason: "seller_phone_matches_rep_phone", field: "phone" };
  }
  return { ok: true };
}

function normalizeEmail(s: string): string {
  return s.trim().toLowerCase();
}

function normalizePhone(s: string): string {
  return s.replace(/[\s-]/g, "");
}
