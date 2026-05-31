// @vitest-environment node
// crypto pulls from node:crypto; needs node env, not jsdom.

import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const FRESH_KEY = randomBytes(32).toString("base64");

let originalKey: string | undefined;

beforeEach(() => {
  originalKey = process.env.ENCRYPTION_KEY;
  process.env.ENCRYPTION_KEY = FRESH_KEY;
});

afterEach(() => {
  if (originalKey === undefined) delete process.env.ENCRYPTION_KEY;
  else process.env.ENCRYPTION_KEY = originalKey;
});

describe("lib/crypto", () => {
  it("round-trips a UTF-8 string", async () => {
    const { encryptField, decryptField } = await import("@/lib/crypto");
    const original = "1234567890123456";
    const ct = encryptField(original);
    expect(ct).not.toContain(original);
    expect(decryptField(ct)).toBe(original);
  });

  it("uses a fresh IV per encryption (same plaintext → different ciphertexts)", async () => {
    const { encryptField } = await import("@/lib/crypto");
    const a = encryptField("hello");
    const b = encryptField("hello");
    expect(a).not.toBe(b);
  });

  it("masks to last 4 characters", async () => {
    const { mask4 } = await import("@/lib/crypto");
    expect(mask4("9876543210")).toBe("****3210");
    expect(mask4("12")).toBe("****12");
  });

  it("rejects an unset ENCRYPTION_KEY", async () => {
    process.env.ENCRYPTION_KEY = "";
    const mod = await import("@/lib/crypto");
    expect(() => mod.encryptField("x")).toThrow(/ENCRYPTION_KEY/);
  });

  it("rejects a key of the wrong length", async () => {
    process.env.ENCRYPTION_KEY = Buffer.from(randomBytes(16)).toString("base64");
    const mod = await import("@/lib/crypto");
    expect(() => mod.encryptField("x")).toThrow(/32 bytes/);
  });

  it("fails decryption when the ciphertext is tampered with", async () => {
    const { encryptField, decryptField } = await import("@/lib/crypto");
    const ct = encryptField("nine-eight-seven");
    // Decode → flip one specific bit of one payload byte → re-encode. Tampering
    // at the base64 surface (slice + char swap) used to occasionally produce a
    // still-valid GCM frame because base64 alignment / Buffer's lenient decode
    // could happen to leave the underlying bytes equivalent (or trim cleanly).
    // Byte-level tamper makes the test deterministic.
    const bytes = Buffer.from(ct, "base64");
    // Flip a bit in the encrypted body region — the IV is the first 12 bytes,
    // the GCM auth tag is the last 16; everything in between is the encrypted
    // payload. Even a 1-bit flip there guarantees the auth tag mismatches.
    const target = Math.floor((bytes.length - 12 - 16) / 2) + 12;
    bytes[target] = bytes[target] ^ 0x01;
    const tampered = bytes.toString("base64");
    expect(() => decryptField(tampered)).toThrow();
  });
});
