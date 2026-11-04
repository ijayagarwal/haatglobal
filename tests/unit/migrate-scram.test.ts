// @vitest-environment node
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { assertScramSafePassword, scramKeys, scramSha256Verifier } from "@/scripts/aws/lib/scram";

describe("SCRAM-SHA-256 verifier", () => {
  it("reproduces the RFC 7677 test exchange", () => {
    // RFC 7677 section 3: user "user", password "pencil".
    const salt = Buffer.from("W22ZaJ0SNY7soEsUEjb6gQ==", "base64");
    const k = scramKeys("pencil", salt, 4096);
    const nonce = "rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0";
    const authMessage = `n=user,r=rOprNGfwEbeRWgbNEkqO,r=${nonce},s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096,c=biws,r=${nonce}`;
    const clientSignature = createHmac("sha256", k.storedKey).update(authMessage).digest();
    const proof = Buffer.from(k.clientKey.map((b, i) => b ^ clientSignature[i]));
    expect(proof.toString("base64")).toBe("dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=");
    expect(createHmac("sha256", k.serverKey).update(authMessage).digest("base64")).toBe(
      "6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=",
    );
  });

  it("formats the verifier the way pg_authid stores it", () => {
    const v = scramSha256Verifier("a".repeat(64), Buffer.alloc(16, 1));
    expect(v).toMatch(
      /^SCRAM-SHA-256\$4096:AQEBAQEBAQEBAQEBAQEBAQ==\$[A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$/,
    );
  });

  it("uses a fresh salt each time", () => {
    expect(scramSha256Verifier("b".repeat(32))).not.toBe(scramSha256Verifier("b".repeat(32)));
  });

  it("accepts only long printable-ASCII passwords", () => {
    expect(() => assertScramSafePassword("short")).toThrow(/16/);
    expect(() => assertScramSafePassword(`${"x".repeat(20)} y`)).toThrow(/ASCII/);
    expect(() => assertScramSafePassword(`${"x".repeat(20)}é`)).toThrow(/ASCII/);
    expect(() => assertScramSafePassword("0123456789abcdef0123456789abcdef")).not.toThrow();
  });
});
