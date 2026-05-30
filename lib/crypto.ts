import "server-only";

/**
 * Field-level encryption for PII at rest (Spec §16.2).
 *
 * AES-256-GCM with a static 32-byte key from env (ENCRYPTION_KEY, base64).
 * Random 12-byte IV per ciphertext + 16-byte auth tag. Stored format is a
 * single base64 string: `IV (12) || TAG (16) || CIPHERTEXT`. Reading back
 * splits the prefix, verifies the tag, and decrypts.
 *
 * The "envelope encryption" upgrade path — wrapping a per-row data key with
 * a KMS-managed master key — lands at P4.C081 (security hardening). The
 * call sites (encryptField / decryptField / mask4) stay the same; only the
 * key-resolution swaps. This is the same one-file swap pattern used for the
 * KYC mocks.
 *
 * Generate a fresh key:
 *   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const KEY_BYTES = 32; // AES-256
const IV_BYTES = 12; // GCM standard
const TAG_BYTES = 16;

function getKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) {
    throw new Error(
      "ENCRYPTION_KEY is not set. Generate one: node -e \"console.log(require('crypto').randomBytes(32).toString('base64'))\"",
    );
  }
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== KEY_BYTES) {
    throw new Error(`ENCRYPTION_KEY must decode to ${KEY_BYTES} bytes (got ${buf.length}).`);
  }
  return buf;
}

/** Encrypt a UTF-8 string. Returns base64 of IV || TAG || CIPHERTEXT. */
export function encryptField(plaintext: string): string {
  if (typeof plaintext !== "string") throw new TypeError("encryptField expects a string");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ct]).toString("base64");
}

/** Decrypt a value produced by encryptField. Throws on tag failure. */
export function decryptField(combined: string): string {
  const buf = Buffer.from(combined, "base64");
  if (buf.length < IV_BYTES + TAG_BYTES + 1) {
    throw new Error("Ciphertext is too short to be valid.");
  }
  const iv = buf.subarray(0, IV_BYTES);
  const tag = buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ct = buf.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", getKey(), iv);
  decipher.setAuthTag(tag);
  const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
  return pt.toString("utf8");
}

/** Last 4 characters of a value, padded with `*`. Safe to render. */
export function mask4(value: string): string {
  return `****${value.slice(-4)}`;
}
