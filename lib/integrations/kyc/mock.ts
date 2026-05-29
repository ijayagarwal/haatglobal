/**
 * Mock KYC verifiers — interface-compatible stand-ins for UIDAI, NSDL, GSTN,
 * DGFT, and NPCI penny-drop until real partners are wired up (post-MVP).
 *
 * Behaviour:
 *   • simulated latency (default 500–2000ms; tests pass [0, 0])
 *   • probabilistic failure (default 95% success; tests pass 1 or 0)
 *   • deterministic failure escape hatches for tests + dev exploration:
 *       - aadhaar "000000000000" → always invalid
 *       - OTP "000000"          → always invalid
 *       - GST starting "00"     → always not found
 *       - IEC "0000000000"      → always not found
 *       - PAN starting "AAAAA"  → always name-mismatch
 *       - IFSC "FAIL0000000"    → penny-drop hard fails
 *       - account holder name "MISMATCH" → returns mismatched-name path
 *
 * OTP rule: the mock issues OTP "123456" for every request and logs it to
 * stderr in development (so the dev can copy-paste it during testing). This
 * matches the runbook + the plan note.
 */

import { randomBytes, randomUUID } from "node:crypto";
import type {
  AadhaarOtpInit,
  AadhaarVerified,
  BankVerifier,
  GstVerified,
  GstVerifier,
  IdentityVerifier,
  IecVerified,
  IecVerifier,
  KycOptions,
  KycServices,
  PanVerified,
  PennyDropVerified,
  VerifierErrorCode,
  VerifierResult,
} from "./types";

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

const DEFAULT_LATENCY: [number, number] = [500, 2000];
const DEFAULT_SUCCESS_RATE = 0.95;
const MOCK_OTP = "123456";
const OTP_TTL_MS = 5 * 60_000; // 5 minutes

type OtpStore = Map<string, { aadhaar: string; phone: string; expiresAt: number }>;
const otpStore: OtpStore = new Map();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function delay([min, max]: [number, number]): Promise<void> {
  if (max <= 0) return Promise.resolve();
  const span = Math.max(0, max - min);
  return sleep(min + Math.random() * span);
}

function err<T = never>(code: VerifierErrorCode, message: string): VerifierResult<T> {
  return { ok: false, code, message };
}

function ok<T>(data: T): VerifierResult<T> {
  return { ok: true, data };
}

function nowIso(): string {
  return new Date().toISOString();
}

function maskAadhaar(aadhaar: string): string {
  return `XXXX-XXXX-${aadhaar.slice(-4)}`;
}

function maskPhone(phone: string): string {
  const last4 = phone.slice(-4);
  return `${"*".repeat(Math.max(0, phone.length - 4))}${last4}`;
}

function maskAccount(account: string): string {
  return `****${account.slice(-4)}`;
}

function maskPan(pan: string): string {
  return `${pan.slice(0, 5)}****${pan.slice(-1)}`;
}

function randomUtr(): string {
  return `UTR${randomBytes(6).toString("hex").toUpperCase()}`;
}

function shouldSucceed(rate: number): boolean {
  return Math.random() < rate;
}

// "Rajesh K. Sharma" vs "Rajesh Kumar Sharma" — both should normalize to a
// 3-token canonical form so fuzzy match holds. Lower-case, strip dots,
// collapse whitespace, keep order.
function normaliseName(name: string): string[] {
  return name.toLowerCase().replace(/\./g, " ").replace(/\s+/g, " ").trim().split(" ");
}

function fuzzyNameMatch(a: string, b: string): "exact" | "fuzzy" | "mismatch" {
  const A = normaliseName(a);
  const B = normaliseName(b);
  if (A.join(" ") === B.join(" ")) return "exact";
  // tokens of one are subset of the other (handles initials, missing middle)
  const setA = new Set(A);
  const setB = new Set(B);
  const longer = A.length >= B.length ? A : B;
  const shorter = A.length >= B.length ? B : A;
  const shorterAllIn = shorter.every((t) => setA.has(t) || setB.has(t));
  // first + last tokens must agree for fuzzy
  const firstMatches = A[0] === B[0];
  const lastMatches = A[A.length - 1] === B[B.length - 1];
  if (shorterAllIn && firstMatches && lastMatches && longer.length - shorter.length <= 2)
    return "fuzzy";
  return "mismatch";
}

// ---------------------------------------------------------------------------
// Identity verifier (Aadhaar OTP + PAN)
// ---------------------------------------------------------------------------

class MockIdentityVerifier implements IdentityVerifier {
  constructor(private opts: Required<KycOptions>) {}

  async initAadhaarOtp({
    aadhaar,
    phone,
  }: {
    aadhaar: string;
    phone: string;
  }): Promise<VerifierResult<AadhaarOtpInit>> {
    await delay(this.opts.latencyMs);

    if (aadhaar === "000000000000") {
      return err("AADHAAR_INVALID", "This Aadhaar number is not valid.");
    }
    if (!shouldSucceed(this.opts.successRate)) {
      return err("PROVIDER_ERROR", "The verification service didn't respond. Try again.");
    }

    const refId = randomUUID();
    const expiresAtMs = Date.now() + OTP_TTL_MS;
    otpStore.set(refId, { aadhaar, phone, expiresAt: expiresAtMs });

    if (process.env.NODE_ENV !== "production") {
      // Surfaces the mock OTP for dev testing — see runbook.
      console.info(`[mock-kyc] OTP "${MOCK_OTP}" sent to ${maskPhone(phone)} (ref ${refId})`);
    }

    return ok({
      refId,
      expiresAt: new Date(expiresAtMs).toISOString(),
      maskedPhone: maskPhone(phone),
    });
  }

  async verifyAadhaarOtp({
    refId,
    otp,
  }: {
    refId: string;
    otp: string;
  }): Promise<VerifierResult<AadhaarVerified>> {
    await delay(this.opts.latencyMs);

    const entry = otpStore.get(refId);
    if (!entry) {
      return err("OTP_NOT_FOUND", "We couldn't find that verification. Start again.");
    }
    if (Date.now() > entry.expiresAt) {
      otpStore.delete(refId);
      return err("OTP_EXPIRED", "That code has expired. Request a fresh one.");
    }
    if (otp === "000000" || otp !== MOCK_OTP) {
      return err("INVALID_OTP", "That code didn't match. Check and try again.");
    }

    otpStore.delete(refId);
    return ok({
      refId,
      maskedAadhaar: maskAadhaar(entry.aadhaar),
      verifiedAt: nowIso(),
    });
  }

  async verifyPan({
    pan,
    nameOnApplication,
    chequeStoragePath,
  }: {
    pan: string;
    nameOnApplication: string;
    chequeStoragePath: string;
  }): Promise<VerifierResult<PanVerified>> {
    await delay(this.opts.latencyMs);

    if (!chequeStoragePath) {
      return err("PAN_INVALID", "Upload the cancelled cheque to proceed.");
    }
    if (pan.startsWith("AAAAA")) {
      return err("PAN_NAME_MISMATCH", "The name on this PAN doesn't match the one you entered.");
    }
    if (!shouldSucceed(this.opts.successRate)) {
      return err("PROVIDER_ERROR", "The PAN verification service didn't respond. Try again.");
    }

    return ok({
      maskedPan: maskPan(pan),
      nameOnPan: nameOnApplication,
      verifiedAt: nowIso(),
    });
  }
}

// ---------------------------------------------------------------------------
// GST verifier
// ---------------------------------------------------------------------------

class MockGstVerifier implements GstVerifier {
  constructor(private opts: Required<KycOptions>) {}

  async verify({ gstNumber }: { gstNumber: string }): Promise<VerifierResult<GstVerified>> {
    await delay(this.opts.latencyMs);

    if (gstNumber.startsWith("00")) {
      return err("GST_NOT_FOUND", "We couldn't find that GSTIN in the registry.");
    }
    if (!shouldSucceed(this.opts.successRate)) {
      return err("PROVIDER_ERROR", "The GSTN service didn't respond. Try again.");
    }

    // State code is the first two digits of GSTIN — round-trip a sensible
    // legal name from the trailing characters for realism.
    const stateCodeMap: Record<string, string> = {
      "08": "Rajasthan",
      "09": "Uttar Pradesh",
      "27": "Maharashtra",
      "29": "Karnataka",
      "33": "Tamil Nadu",
    };
    const state = stateCodeMap[gstNumber.slice(0, 2)] ?? "Rajasthan";

    return ok({
      gstNumber,
      businessLegalName: "GANGES HANDICRAFTS PRIVATE LIMITED",
      state,
      status: "active",
      verifiedAt: nowIso(),
    });
  }
}

// ---------------------------------------------------------------------------
// IEC verifier
// ---------------------------------------------------------------------------

class MockIecVerifier implements IecVerifier {
  constructor(private opts: Required<KycOptions>) {}

  async verify({ iecCode }: { iecCode: string }): Promise<VerifierResult<IecVerified>> {
    await delay(this.opts.latencyMs);

    if (iecCode === "0000000000") {
      return err("IEC_NOT_FOUND", "We couldn't find that IEC in the DGFT registry.");
    }
    if (!shouldSucceed(this.opts.successRate)) {
      return err("PROVIDER_ERROR", "The DGFT service didn't respond. Try again.");
    }

    return ok({
      iecCode,
      holderName: "GANGES HANDICRAFTS PRIVATE LIMITED",
      status: "active",
      verifiedAt: nowIso(),
    });
  }
}

// ---------------------------------------------------------------------------
// Bank verifier (penny-drop)
// ---------------------------------------------------------------------------

class MockBankVerifier implements BankVerifier {
  constructor(private opts: Required<KycOptions>) {}

  async pennyDrop({
    ifsc,
    accountNumber,
    accountHolderName,
  }: {
    ifsc: string;
    accountNumber: string;
    accountHolderName: string;
  }): Promise<VerifierResult<PennyDropVerified>> {
    await delay(this.opts.latencyMs);

    if (ifsc === "FAIL0000000") {
      return err("ACCOUNT_INVALID", "The bank rejected the verification deposit.");
    }
    if (!shouldSucceed(this.opts.successRate)) {
      return err("PROVIDER_ERROR", "The penny-drop service didn't respond. Try again.");
    }

    // Bank returns the actual name on file. To exercise the mismatch UX path,
    // sellers can type "MISMATCH" as the holder name — mock returns a
    // different name so the UI can prompt for correction.
    const bankNameOnFile =
      accountHolderName.toUpperCase() === "MISMATCH"
        ? "RAJESH KUMAR SHARMA"
        : accountHolderName.toUpperCase();
    const match = fuzzyNameMatch(accountHolderName, bankNameOnFile);

    if (match === "mismatch") {
      return err(
        "ACCOUNT_NAME_MISMATCH",
        `The bank account is in the name "${bankNameOnFile}". Update the holder name to match.`,
      );
    }

    return ok({
      ifsc,
      maskedAccountNumber: maskAccount(accountNumber),
      matchedName: bankNameOnFile,
      mode: match,
      utr: randomUtr(),
      verifiedAt: nowIso(),
    });
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createMockKycServices(options: KycOptions = {}): KycServices {
  const resolved: Required<KycOptions> = {
    latencyMs: options.latencyMs ?? DEFAULT_LATENCY,
    successRate: options.successRate ?? DEFAULT_SUCCESS_RATE,
  };
  return {
    identity: new MockIdentityVerifier(resolved),
    gst: new MockGstVerifier(resolved),
    iec: new MockIecVerifier(resolved),
    bank: new MockBankVerifier(resolved),
  };
}

/** Exposed for tests that need to reset OTP state between runs. */
export function __resetMockKycOtpStore(): void {
  otpStore.clear();
}

/** The fixed OTP the mock issues. Exported so tests don't hard-code "123456" in two places. */
export const MOCK_OTP_CODE = MOCK_OTP;
