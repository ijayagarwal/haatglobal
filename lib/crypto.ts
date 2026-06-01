import "server-only";

/**
 * Field-level encryption for PII at rest — Build Spec §16.2, Plan P4.C081.
 *
 * Envelope encryption with a simulated KMS:
 *
 *   • A 32-byte random Data Encryption Key (DEK) is generated per
 *     ciphertext + used to AES-256-GCM the plaintext.
 *   • The DEK itself is then AES-256-GCM-wrapped under the master Key
 *     Encryption Key (KEK) loaded from `ENCRYPTION_KEY`. In the AWS
 *     model the KEK lives in KMS; we simulate that here with the env
 *     var. When we cut over to real AWS KMS the only change is
 *     swapping `wrapKey`/`unwrapKey` for KMS `Encrypt`/`Decrypt` calls.
 *
 * Why envelope rather than direct?
 *   • Key rotation is local — re-wrap every row's DEK without
 *     re-encrypting the payloads.
 *   • Per-ciphertext key material limits the blast radius of an
 *     extraction attack against one decrypted row.
 *   • Production KMS providers (AWS, GCP, Vault) all use this shape;
 *     keeping our code-side shape compatible is the cheapest possible
 *     hardening posture.
 *
 * Storage format (single base64-encoded blob):
 *
 *   version_byte (1) ||
 *     v=0x01 — envelope:
 *                 wrap_iv(12) || wrap_tag(16) || wrapped_dek(32) ||
 *                 data_iv(12) || data_tag(16) || data_ct(N)
 *
 * `decryptField` reads either the new envelope shape (v=0x01) or the
 * legacy direct-encrypt shape (no version byte, IV || TAG || CT) so
 * existing rows continue to decrypt while new writes use envelope.
 *
 * Generate a fresh master key:
 *   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const KEY_BYTES = 32; // AES-256
const IV_BYTES = 12; // GCM standard
const TAG_BYTES = 16;
const ENVELOPE_VERSION = 0x01;
const ENVELOPE_HEADER_BYTES = 1 + IV_BYTES + TAG_BYTES + KEY_BYTES + IV_BYTES + TAG_BYTES;

function getMasterKey(): Buffer {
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

/** Wrap a 32-byte DEK with the master key — simulated KMS Encrypt. */
function wrapKey(dek: Buffer, master: Buffer): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", master, iv);
  const wrapped = Buffer.concat([cipher.update(dek), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, wrapped]);
}

/** Unwrap a wrapped DEK — simulated KMS Decrypt. */
function unwrapKey(wrappedBlob: Buffer, master: Buffer): Buffer {
  const iv = wrappedBlob.subarray(0, IV_BYTES);
  const tag = wrappedBlob.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ct = wrappedBlob.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", master, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

/**
 * Encrypt a UTF-8 string with envelope encryption (v=0x01).
 */
export function encryptField(plaintext: string): string {
  if (typeof plaintext !== "string") throw new TypeError("encryptField expects a string");
  const master = getMasterKey();
  const dek = randomBytes(KEY_BYTES);
  const wrapped = wrapKey(dek, master);

  const dataIv = randomBytes(IV_BYTES);
  const dataCipher = createCipheriv("aes-256-gcm", dek, dataIv);
  const dataCt = Buffer.concat([dataCipher.update(plaintext, "utf8"), dataCipher.final()]);
  const dataTag = dataCipher.getAuthTag();

  return Buffer.concat([
    Buffer.from([ENVELOPE_VERSION]),
    wrapped,
    dataIv,
    dataTag,
    dataCt,
  ]).toString("base64");
}

/**
 * Decrypt a ciphertext produced by encryptField. Supports both the
 * new envelope shape (v=0x01) and the legacy direct-encrypt shape
 * so existing rows continue to read.
 */
export function decryptField(combined: string): string {
  const buf = Buffer.from(combined, "base64");
  if (buf.length === 0) throw new Error("Ciphertext is empty.");

  // Envelope v=0x01 leads with a version byte; the legacy header is
  // IV(12) || TAG(16) (no version), so we test the version-byte
  // shape first by length + first-byte match. The 1-in-256 chance
  // that a legacy IV happens to start with 0x01 is caught by the
  // tag failure on unwrapKey + we fall through to the legacy path.
  if (buf[0] === ENVELOPE_VERSION && buf.length >= ENVELOPE_HEADER_BYTES + 1) {
    try {
      return decryptEnvelope(buf);
    } catch {
      // Fall through to legacy on tag failure — handles the rare
      // legacy IV-collision case.
    }
  }
  if (buf.length < IV_BYTES + TAG_BYTES + 1) {
    throw new Error("Ciphertext is too short to be valid.");
  }
  return decryptLegacy(buf);
}

function decryptEnvelope(buf: Buffer): string {
  const master = getMasterKey();
  let cursor = 1; // skip version byte
  const wrappedBlob = buf.subarray(cursor, cursor + IV_BYTES + TAG_BYTES + KEY_BYTES);
  cursor += IV_BYTES + TAG_BYTES + KEY_BYTES;
  const dek = unwrapKey(wrappedBlob, master);

  const dataIv = buf.subarray(cursor, cursor + IV_BYTES);
  cursor += IV_BYTES;
  const dataTag = buf.subarray(cursor, cursor + TAG_BYTES);
  cursor += TAG_BYTES;
  const dataCt = buf.subarray(cursor);

  const decipher = createDecipheriv("aes-256-gcm", dek, dataIv);
  decipher.setAuthTag(dataTag);
  const pt = Buffer.concat([decipher.update(dataCt), decipher.final()]);
  return pt.toString("utf8");
}

function decryptLegacy(buf: Buffer): string {
  const master = getMasterKey();
  const iv = buf.subarray(0, IV_BYTES);
  const tag = buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ct = buf.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", master, iv);
  decipher.setAuthTag(tag);
  const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
  return pt.toString("utf8");
}

/** Last 4 characters of a value, padded with `*`. Safe to render. */
export function mask4(value: string): string {
  return `****${value.slice(-4)}`;
}
