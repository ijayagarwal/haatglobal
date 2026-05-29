// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  __resetMockKycOtpStore,
  createMockKycServices,
  MOCK_OTP_CODE,
} from "@/lib/integrations/kyc/mock";

const NO_LATENCY: [number, number] = [0, 0];

function services(successRate = 1) {
  return createMockKycServices({ latencyMs: NO_LATENCY, successRate });
}

beforeEach(() => {
  __resetMockKycOtpStore();
});

describe("MockIdentityVerifier — Aadhaar OTP", () => {
  it("issues a refId, masks the phone, and verifies with the canonical OTP", async () => {
    const kyc = services();
    const init = await kyc.identity.initAadhaarOtp({
      aadhaar: "234517892345",
      phone: "+919509612425",
    });
    expect(init.ok).toBe(true);
    if (!init.ok) return;
    expect(init.data.refId).toMatch(/[0-9a-f-]{36}/);
    expect(init.data.maskedPhone).toMatch(/^\*+2425$/);

    const verify = await kyc.identity.verifyAadhaarOtp({
      refId: init.data.refId,
      otp: MOCK_OTP_CODE,
    });
    expect(verify.ok).toBe(true);
    if (verify.ok) expect(verify.data.maskedAadhaar).toBe("XXXX-XXXX-2345");
  });

  it("rejects the canonical-invalid Aadhaar without sending an OTP", async () => {
    const kyc = services();
    const init = await kyc.identity.initAadhaarOtp({
      aadhaar: "000000000000",
      phone: "+919509612425",
    });
    expect(init.ok).toBe(false);
    if (!init.ok) expect(init.code).toBe("AADHAAR_INVALID");
  });

  it("rejects a wrong OTP with INVALID_OTP", async () => {
    const kyc = services();
    const init = await kyc.identity.initAadhaarOtp({
      aadhaar: "234517892345",
      phone: "+919509612425",
    });
    if (!init.ok) throw new Error("init failed");

    const verify = await kyc.identity.verifyAadhaarOtp({
      refId: init.data.refId,
      otp: "999999",
    });
    expect(verify.ok).toBe(false);
    if (!verify.ok) expect(verify.code).toBe("INVALID_OTP");
  });

  it("rejects an unknown refId with OTP_NOT_FOUND", async () => {
    const kyc = services();
    const verify = await kyc.identity.verifyAadhaarOtp({
      refId: "no-such-ref",
      otp: MOCK_OTP_CODE,
    });
    expect(verify.ok).toBe(false);
    if (!verify.ok) expect(verify.code).toBe("OTP_NOT_FOUND");
  });

  it("returns PROVIDER_ERROR when successRate=0", async () => {
    const kyc = services(0);
    const init = await kyc.identity.initAadhaarOtp({
      aadhaar: "234517892345",
      phone: "+919509612425",
    });
    expect(init.ok).toBe(false);
    if (!init.ok) expect(init.code).toBe("PROVIDER_ERROR");
  });
});

describe("MockIdentityVerifier — PAN", () => {
  it("verifies a PAN with a cheque path", async () => {
    const kyc = services();
    const result = await kyc.identity.verifyPan({
      pan: "BCDEF1234G",
      nameOnApplication: "Rajesh Kumar Sharma",
      chequeStoragePath: "kyc/seller-1/cheque.jpg",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.maskedPan).toBe("BCDEF****G");
      expect(result.data.nameOnPan).toBe("Rajesh Kumar Sharma");
    }
  });

  it("requires a cheque path", async () => {
    const kyc = services();
    const result = await kyc.identity.verifyPan({
      pan: "BCDEF1234G",
      nameOnApplication: "Rajesh Kumar Sharma",
      chequeStoragePath: "",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("PAN_INVALID");
  });

  it("flags PAN_NAME_MISMATCH on the canonical-mismatch PAN", async () => {
    const kyc = services();
    const result = await kyc.identity.verifyPan({
      pan: "AAAAA1234G",
      nameOnApplication: "Rajesh Kumar Sharma",
      chequeStoragePath: "kyc/seller-1/cheque.jpg",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("PAN_NAME_MISMATCH");
  });
});

describe("MockGstVerifier", () => {
  it("returns the registered legal name + state for a valid GSTIN", async () => {
    const kyc = services();
    const result = await kyc.gst.verify({ gstNumber: "08AAACG1234A1Z5" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.businessLegalName).toBeTruthy();
      expect(result.data.state).toBe("Rajasthan");
      expect(result.data.status).toBe("active");
    }
  });

  it("returns GST_NOT_FOUND for the canonical-missing prefix", async () => {
    const kyc = services();
    const result = await kyc.gst.verify({ gstNumber: "00ABCDE1234F1Z5" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("GST_NOT_FOUND");
  });
});

describe("MockIecVerifier", () => {
  it("returns the holder name for a valid IEC", async () => {
    const kyc = services();
    const result = await kyc.iec.verify({ iecCode: "ABCDE12345" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.holderName).toBeTruthy();
  });

  it("returns IEC_NOT_FOUND for the canonical-missing code", async () => {
    const kyc = services();
    const result = await kyc.iec.verify({ iecCode: "0000000000" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("IEC_NOT_FOUND");
  });
});

describe("MockBankVerifier — penny-drop", () => {
  it("returns matchedName + UTR for an exact-name account", async () => {
    const kyc = services();
    const result = await kyc.bank.pennyDrop({
      ifsc: "HDFC0000123",
      accountNumber: "0123456789",
      accountHolderName: "Rajesh Kumar Sharma",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.mode).toBe("exact");
      expect(result.data.maskedAccountNumber).toBe("****6789");
      expect(result.data.utr).toMatch(/^UTR[0-9A-F]{12}$/);
    }
  });

  it("accepts a fuzzy name match (initials/missing middle)", async () => {
    const kyc = services();
    // Bank-on-file will be uppercased "RAJESH K SHARMA"; seller typed full
    // form. Fuzzy match should accept and report mode=fuzzy.
    const result = await kyc.bank.pennyDrop({
      ifsc: "HDFC0000123",
      accountNumber: "0123456789",
      accountHolderName: "Rajesh K Sharma",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(["exact", "fuzzy"]).toContain(result.data.mode);
  });

  it("returns ACCOUNT_NAME_MISMATCH when the bank reports a different name", async () => {
    const kyc = services();
    // The MISMATCH sentinel forces the mock bank-on-file name to be different
    // ("RAJESH KUMAR SHARMA") which won't fuzzy-match "MISMATCH".
    const result = await kyc.bank.pennyDrop({
      ifsc: "HDFC0000123",
      accountNumber: "0123456789",
      accountHolderName: "MISMATCH",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("ACCOUNT_NAME_MISMATCH");
  });

  it("returns ACCOUNT_INVALID for the canonical-failing IFSC", async () => {
    const kyc = services();
    const result = await kyc.bank.pennyDrop({
      ifsc: "FAIL0000000",
      accountNumber: "0123456789",
      accountHolderName: "Rajesh Kumar Sharma",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("ACCOUNT_INVALID");
  });
});

describe("Latency simulation", () => {
  afterEach(() => {
    __resetMockKycOtpStore();
  });

  it("respects the provided latency window", async () => {
    const kyc = createMockKycServices({ latencyMs: [40, 60], successRate: 1 });
    const t0 = Date.now();
    await kyc.gst.verify({ gstNumber: "08AAACG1234A1Z5" });
    const elapsed = Date.now() - t0;
    expect(elapsed).toBeGreaterThanOrEqual(35);
    expect(elapsed).toBeLessThan(200);
  });
});
