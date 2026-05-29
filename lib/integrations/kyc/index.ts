/**
 * KYC services entry point.
 *
 * Callers (Server Actions, lib/seller/*, /admin) import `kyc` from here and
 * never reach into provider modules directly. That lets us swap the real
 * UIDAI / NSDL / GSTN / DGFT / penny-drop providers in by flipping
 * KYC_PROVIDER=real in the environment without touching call sites.
 *
 * Memoised across the module's lifetime so OTP state (held in-process for
 * the mock) survives between requests. In a multi-worker production setup
 * the mock isn't appropriate anyway — by then we're on `real` and OTP state
 * is the provider's problem.
 */

import "server-only";

import { env } from "@/lib/env";
import { createMockKycServices } from "./mock";
import type { KycServices } from "./types";

let cached: KycServices | null = null;

function build(): KycServices {
  switch (env.KYC_PROVIDER) {
    case "mock":
      return createMockKycServices();
    case "real":
      // Real providers wire up post-MVP (UIDAI, NSDL, GSTN, DGFT, NPCI
      // penny-drop). For now fail loudly rather than silently mock — the
      // env switch is the contract.
      throw new Error(
        "KYC_PROVIDER=real is not yet implemented. Set KYC_PROVIDER=mock or wire up a real provider in lib/integrations/kyc/.",
      );
    default:
      throw new Error(`Unknown KYC_PROVIDER: ${env.KYC_PROVIDER}`);
  }
}

export const kyc: KycServices = new Proxy({} as KycServices, {
  get(_target, prop: keyof KycServices) {
    if (!cached) cached = build();
    return cached[prop];
  },
});

export type {
  AadhaarOtpInit,
  AadhaarVerified,
  GstVerified,
  IecVerified,
  KycServices,
  PanVerified,
  PennyDropVerified,
  VerifierErrorCode,
  VerifierResult,
} from "./types";
