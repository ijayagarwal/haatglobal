// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  completionErrorMessage,
  completionUrl,
  loginErrorCode,
  planCompletion,
  trustedOriginsFor,
} from "@/lib/auth/completion";

const buyer = { id: "u1", email: "buyer@example.com", name: "Asha" };
const seller = { id: "u2", email: "maker@example.com", intent: "seller" };

describe("planCompletion", () => {
  it("sends a Better Auth error to /login as its code, keeping the destination", () => {
    const plan = planCompletion({ error: "TOKEN_EXPIRED", next: "/cart", user: null });
    expect(plan).toEqual({ kind: "redirect", to: "/login?error=TOKEN_EXPIRED&next=%2Fcart" });
    expect(planCompletion({ error: "account_not_linked", next: null, user: null })).toEqual({
      kind: "redirect",
      to: "/login?error=account_not_linked",
    });
  });

  it("never passes raw query text on to /login", () => {
    for (const error of ["<script>alert(1)</script>", "Sign in at evil.example", "constructor"]) {
      expect(planCompletion({ error, next: "//evil.example", user: null })).toEqual({
        kind: "redirect",
        to: "/login?error=unknown",
      });
    }
  });

  it("asks a visitor with no session to sign in, keeping the destination", () => {
    expect(planCompletion({ error: null, next: "/orders", user: null })).toEqual({
      kind: "redirect",
      to: "/login?next=%2Forders",
    });
  });

  it("completes a buyer to the requested same-site path", () => {
    expect(planCompletion({ error: null, next: "/p/indigo-throw", user: buyer })).toEqual({
      kind: "complete",
      user: buyer,
      welcome: "buyer",
      to: "/p/indigo-throw",
    });
  });

  it("refuses an off-site next", () => {
    for (const next of ["//evil.com", "https://evil.com", "/\\evil.com"]) {
      const plan = planCompletion({ error: null, next, user: buyer });
      expect(plan.kind === "complete" && plan.to).toBe("/");
    }
  });

  it("resumes seller onboarding when a seller lands on the bare homepage", () => {
    expect(planCompletion({ error: null, next: null, user: seller })).toEqual({
      kind: "complete",
      user: seller,
      profileType: "seller",
      welcome: "seller",
      to: "/seller/signup/business",
    });
  });

  it("keeps a seller's explicit destination", () => {
    const plan = planCompletion({ error: null, next: "/seller/listings", user: seller });
    expect(plan.kind === "complete" && plan.to).toBe("/seller/listings");
  });
});

describe("completionErrorMessage", () => {
  it("falls back to the Supabase-mode sentence for unknown codes", () => {
    expect(completionErrorMessage("state_mismatch")).toBe("Could not complete sign-in.");
    expect(completionErrorMessage("unknown")).toBe("Could not complete sign-in.");
  });

  it("is safe for any string from the query, Object.prototype names included", () => {
    for (const code of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      expect(completionErrorMessage(code)).toBe("Could not complete sign-in.");
      expect(loginErrorCode(code)).toBe("unknown");
    }
    expect(completionErrorMessage("TOKEN_EXPIRED")).toBe(
      "That link has expired. Request a new one.",
    );
    expect(loginErrorCode("INVALID_TOKEN")).toBe("INVALID_TOKEN");
  });
});

describe("completionUrl", () => {
  it("builds the absolute callback, omitting next for the homepage", () => {
    expect(completionUrl("https://haatglobal.com")).toBe("https://haatglobal.com/auth/complete");
    expect(completionUrl("https://haatglobal.com/", "/")).toBe(
      "https://haatglobal.com/auth/complete",
    );
    expect(completionUrl("https://haatglobal.com", "/seller/signup/business")).toBe(
      "https://haatglobal.com/auth/complete?next=%2Fseller%2Fsignup%2Fbusiness",
    );
  });

  it("drops an unsafe next", () => {
    expect(completionUrl("https://haatglobal.com", "//evil.com")).toBe(
      "https://haatglobal.com/auth/complete",
    );
  });
});

describe("trustedOriginsFor", () => {
  it("trusts the app origin and its www twin", () => {
    expect(trustedOriginsFor("https://haatglobal.com")).toEqual([
      "https://haatglobal.com",
      "https://www.haatglobal.com",
    ]);
  });

  it("trusts the apex twin of a www app URL", () => {
    expect(trustedOriginsFor("https://www.haatglobal.com/")).toEqual([
      "https://www.haatglobal.com",
      "https://haatglobal.com",
    ]);
  });

  it("adds no twin for localhost", () => {
    expect(trustedOriginsFor("http://localhost:3000")).toEqual(["http://localhost:3000"]);
  });
});
