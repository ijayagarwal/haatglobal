/**
 * KYC integration types.
 *
 * Every external KYC provider (UIDAI, NSDL, GSTN, DGFT, NPCI penny-drop,
 * etc.) sits behind one of these interfaces. At MVP only the mock impl
 * exists (`lib/integrations/kyc/mock.ts`); production providers slot in by
 * implementing the same surface and getting picked by the factory at
 * `lib/integrations/kyc/index.ts`.
 *
 * Result shape is a discriminated union — `ok: true` carries a typed data
 * payload, `ok: false` carries a typed error code + human-readable message.
 * Server Actions can branch on `code` for UX, and never have to parse
 * messages.
 *
 * Field-rep compliance note: the seller signup Aadhaar OTP must be delivered
 * to the seller's phone, never the rep's. This is enforced server-side at
 * the call boundary (Server Action), not inside the verifier — the verifier
 * trusts that the `phone` it receives is the right one.
 */

// ---------------------------------------------------------------------------
// Result envelope
// ---------------------------------------------------------------------------

export type VerifierErrorCode =
  | "INVALID_OTP"
  | "OTP_EXPIRED"
  | "OTP_NOT_FOUND"
  | "AADHAAR_INVALID"
  | "GST_NOT_FOUND"
  | "GST_INACTIVE"
  | "IEC_NOT_FOUND"
  | "PAN_INVALID"
  | "PAN_NAME_MISMATCH"
  | "ACCOUNT_INVALID"
  | "ACCOUNT_NAME_MISMATCH"
  | "PROVIDER_ERROR";

export type VerifierOk<T> = { ok: true; data: T };
export type VerifierErr = { ok: false; code: VerifierErrorCode; message: string };
export type VerifierResult<T> = VerifierOk<T> | VerifierErr;

// ---------------------------------------------------------------------------
// Identity — Aadhaar (OTP) + PAN
// ---------------------------------------------------------------------------

export type AadhaarOtpInit = {
  refId: string;
  expiresAt: string; // ISO 8601
  maskedPhone: string; // "******2345"
};

export type AadhaarVerified = {
  refId: string;
  maskedAadhaar: string; // "XXXX-XXXX-1234"
  nameOnAadhaar?: string;
  verifiedAt: string;
};

export type PanVerified = {
  maskedPan: string; // "ABCDE****F"
  nameOnPan: string;
  verifiedAt: string;
};

export interface IdentityVerifier {
  /**
   * Trigger an Aadhaar OTP. The OTP is sent to the supplied phone — caller
   * (Server Action) is responsible for ensuring this is the seller's own
   * phone, never the field-rep's.
   */
  initAadhaarOtp(input: {
    aadhaar: string;
    phone: string;
  }): Promise<VerifierResult<AadhaarOtpInit>>;

  /** Verify an OTP issued by `initAadhaarOtp`. */
  verifyAadhaarOtp(input: { refId: string; otp: string }): Promise<VerifierResult<AadhaarVerified>>;

  /**
   * Verify a PAN against a name + a cancelled-cheque image (uploaded to
   * Supabase Storage; the path is what's passed here). The mock returns
   * matched/mismatched name responses; production hits NSDL.
   */
  verifyPan(input: {
    pan: string;
    nameOnApplication: string;
    chequeStoragePath: string;
  }): Promise<VerifierResult<PanVerified>>;
}

// ---------------------------------------------------------------------------
// GST + IEC (Spec §7.1 Step 4)
// ---------------------------------------------------------------------------

export type GstVerified = {
  gstNumber: string;
  businessLegalName: string;
  state: string;
  status: "active" | "cancelled" | "suspended";
  verifiedAt: string;
};

export interface GstVerifier {
  verify(input: { gstNumber: string }): Promise<VerifierResult<GstVerified>>;
}

export type IecVerified = {
  iecCode: string;
  holderName: string;
  status: "active" | "cancelled";
  verifiedAt: string;
};

export interface IecVerifier {
  verify(input: { iecCode: string }): Promise<VerifierResult<IecVerified>>;
}

// ---------------------------------------------------------------------------
// Bank (penny-drop, Spec §7.1 Step 5)
// ---------------------------------------------------------------------------

export type PennyDropVerified = {
  ifsc: string;
  maskedAccountNumber: string; // "****3210"
  matchedName: string;
  mode: "exact" | "fuzzy"; // exact name match vs. close enough
  utr: string; // mock UTR for the ₹1 deposit
  verifiedAt: string;
};

export interface BankVerifier {
  /**
   * Penny-drop: deposit ₹1, read the name back from the bank, return whether
   * it matches what the seller said their name was. Per spec §15.1 we accept
   * "fuzzy" matches (e.g., "Rajesh K. Sharma" vs. "Rajesh Kumar Sharma") and
   * surface those for confirmation; only exact mismatch is a hard fail.
   */
  pennyDrop(input: {
    ifsc: string;
    accountNumber: string;
    accountHolderName: string;
  }): Promise<VerifierResult<PennyDropVerified>>;
}

// ---------------------------------------------------------------------------
// Aggregate service surface — what callers actually import
// ---------------------------------------------------------------------------

export interface KycServices {
  identity: IdentityVerifier;
  gst: GstVerifier;
  iec: IecVerifier;
  bank: BankVerifier;
}

/**
 * Options accepted by both mock and real factories. Tests pass
 * `latencyMs: [0, 0]` and `successRate: 1` for deterministic runs.
 */
export type KycOptions = {
  /** Random latency window for the mock; ignored by real providers. */
  latencyMs?: [number, number];
  /** Mock success probability 0..1; default 0.95. */
  successRate?: number;
};
