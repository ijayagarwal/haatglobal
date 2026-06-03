/**
 * Rep-impersonation guards — Plan P6.C014.
 *
 * Pin the adversarial cases the Aadhaar OTP hard rule has to
 * survive (AGENTS.md item 9): a rep cannot make the OTP land on
 * their own device, no matter how clever the input.
 */

import { describe, expect, it } from "vitest";
import { guardRepAadhaarPhone, guardRepOnboardingSeed } from "@/lib/field-rep/guards";

const REP = { email: "rep@haat.shop", phone: "9876543210" };

describe("guardRepOnboardingSeed — email guard", () => {
  it("rejects an exact email match", () => {
    const r = guardRepOnboardingSeed(REP, { email: "rep@haat.shop", phone: "9000000000" });
    expect(r).toEqual({ ok: false, reason: "rep_email_self", field: "email" });
  });

  it("rejects a case-only difference", () => {
    const r = guardRepOnboardingSeed(REP, { email: "REP@HAAT.SHOP", phone: "9000000000" });
    expect(r).toEqual({ ok: false, reason: "rep_email_self", field: "email" });
  });

  it("rejects a whitespace-padded variant", () => {
    const r = guardRepOnboardingSeed(REP, {
      email: "  rep@haat.shop  ",
      phone: "9000000000",
    });
    expect(r).toEqual({ ok: false, reason: "rep_email_self", field: "email" });
  });

  it("allows a distinct seller email", () => {
    const r = guardRepOnboardingSeed(REP, { email: "priya@example.com", phone: "9000000000" });
    expect(r).toEqual({ ok: true });
  });

  it("does not match when rep has no email", () => {
    const r = guardRepOnboardingSeed(
      { email: null, phone: REP.phone },
      { email: "anything@x.com", phone: "9000000000" },
    );
    expect(r).toEqual({ ok: true });
  });
});

describe("guardRepOnboardingSeed — phone guard", () => {
  it("rejects an exact phone match", () => {
    const r = guardRepOnboardingSeed(REP, {
      email: "priya@example.com",
      phone: "9876543210",
    });
    expect(r).toEqual({ ok: false, reason: "rep_phone_self", field: "phone" });
  });

  it("rejects a phone match with spaces", () => {
    const r = guardRepOnboardingSeed(REP, {
      email: "priya@example.com",
      phone: "98765 43210",
    });
    expect(r).toEqual({ ok: false, reason: "rep_phone_self", field: "phone" });
  });

  it("rejects a phone match with hyphens", () => {
    const r = guardRepOnboardingSeed(REP, {
      email: "priya@example.com",
      phone: "98765-43210",
    });
    expect(r).toEqual({ ok: false, reason: "rep_phone_self", field: "phone" });
  });

  it("allows a different phone with the same last 4 digits (no partial match)", () => {
    const r = guardRepOnboardingSeed(REP, {
      email: "priya@example.com",
      phone: "9999993210",
    });
    expect(r).toEqual({ ok: true });
  });

  it("does not match when rep has no phone", () => {
    const r = guardRepOnboardingSeed(
      { email: REP.email, phone: null },
      { email: "priya@example.com", phone: "9876543210" },
    );
    expect(r).toEqual({ ok: true });
  });

  it("reports email failure first when both match", () => {
    const r = guardRepOnboardingSeed(REP, { email: "rep@haat.shop", phone: "9876543210" });
    expect(r).toEqual({ ok: false, reason: "rep_email_self", field: "email" });
  });
});

describe("guardRepAadhaarPhone", () => {
  it("rejects when the seller's locked phone equals the rep's phone", () => {
    const r = guardRepAadhaarPhone(REP, "9876543210");
    expect(r).toEqual({
      ok: false,
      reason: "seller_phone_matches_rep_phone",
      field: "phone",
    });
  });

  it("rejects despite a whitespace difference in seller phone", () => {
    const r = guardRepAadhaarPhone(REP, "98765 43210");
    expect(r).toEqual({
      ok: false,
      reason: "seller_phone_matches_rep_phone",
      field: "phone",
    });
  });

  it("rejects despite a hyphen in seller phone", () => {
    const r = guardRepAadhaarPhone(REP, "98765-43210");
    expect(r).toEqual({
      ok: false,
      reason: "seller_phone_matches_rep_phone",
      field: "phone",
    });
  });

  it("allows a distinct seller phone", () => {
    const r = guardRepAadhaarPhone(REP, "9000000000");
    expect(r).toEqual({ ok: true });
  });

  it("allows when rep has no phone on file", () => {
    const r = guardRepAadhaarPhone({ email: REP.email, phone: null }, "9876543210");
    expect(r).toEqual({ ok: true });
  });

  it("allows when seller phone is empty (caller handles separately)", () => {
    const r = guardRepAadhaarPhone(REP, "");
    expect(r).toEqual({ ok: true });
  });
});
