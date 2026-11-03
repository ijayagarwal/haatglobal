/**
 * import-auth's pure half: Supabase auth rows → Better Auth rows (ADR-014),
 * plus the guards, checks and SQL text around them. No I/O:
 * scripts/aws/import-auth.ts owns the connections and files. Tests:
 * tests/unit/auth-import.test.ts.
 *
 * The mapping (lib/db/schema/auth.ts is the contract):
 *   auth_users     id = auth.users.id; email trimmed and lowercased;
 *                  name = user_metadata name, else full_name (Google's key),
 *                  else "" (the column is NOT NULL), read the way
 *                  lib/auth/auth-user.ts reads it in Supabase mode;
 *                  email_verified = email_confirmed_at IS NOT NULL;
 *                  intent = user_metadata.intent when it is a string;
 *                  created_at / updated_at copied to the microsecond.
 *   auth_accounts  "credential": account_id = the user id, password = the
 *                  Supabase bcrypt hash verbatim (lib/auth/password.ts
 *                  verifies it and upgrades it at the next sign-in);
 *                  "google": account_id = auth.identities.provider_id, the
 *                  Google `sub`.
 *
 * Not imported: email identities (the credential account stands in for
 * them), sessions and refresh tokens (everyone signs in once more), MFA
 * (none in production). Skipped and reported: soft-deleted, SSO, anonymous
 * and email-less users. Bans are reported but not carried: auth_users has
 * no ban column.
 *
 * Timestamps travel as Postgres text ("2026-11-03 12:34:56.123456+00") from
 * source to target and are never turned into JS Dates, which hold
 * milliseconds only.
 */

import { createHash } from "node:crypto";
import { parseArgs, stringFlag } from "./args";
import { assertSafeTargets, type EnvMap, parseDbUrl } from "./config";
import { type CopyField, copyRowsToRecords, parseCopyText } from "./copy-text";
import { type CheckResult, formatTable } from "./report";

// ---------------------------------------------------------------------------
// Source shapes

/**
 * Column order of `COPY auth.users TO STDOUT` (no column list), as the backup
 * writes it: attnum order without the generated column confirmed_at.
 * Measured read-only on production (Postgres 17.6) on 2026-11-04.
 */
export const SUPABASE_USERS_COPY_COLUMNS = [
  "instance_id",
  "id",
  "aud",
  "role",
  "email",
  "encrypted_password",
  "email_confirmed_at",
  "invited_at",
  "confirmation_token",
  "confirmation_sent_at",
  "recovery_token",
  "recovery_sent_at",
  "email_change_token_new",
  "email_change",
  "email_change_sent_at",
  "last_sign_in_at",
  "raw_app_meta_data",
  "raw_user_meta_data",
  "is_super_admin",
  "created_at",
  "updated_at",
  "phone",
  "phone_confirmed_at",
  "phone_change",
  "phone_change_token",
  "phone_change_sent_at",
  "email_change_token_current",
  "email_change_confirm_status",
  "banned_until",
  "reauthentication_token",
  "reauthentication_sent_at",
  "is_sso_user",
  "deleted_at",
  "is_anonymous",
] as const;

/** Same for auth.identities: attnum order without the generated column email. */
export const SUPABASE_IDENTITIES_COPY_COLUMNS = [
  "provider_id",
  "user_id",
  "identity_data",
  "provider",
  "last_sign_in_at",
  "created_at",
  "updated_at",
  "id",
] as const;

export type SourceUser = {
  id: string;
  email: string | null;
  encryptedPassword: string | null;
  emailConfirmedAt: string | null;
  /** raw_user_meta_data as JSON text. */
  rawUserMetaData: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  deletedAt: string | null;
  bannedUntil: string | null;
  isSsoUser: boolean;
  isAnonymous: boolean;
};

export type SourceIdentity = {
  id: string;
  userId: string;
  provider: string;
  /** The provider's id for the person: Google's `sub`. */
  providerId: string;
  /** identity_data as JSON text. */
  identityData: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

/** Counts the source database computes itself, in the same snapshot as the read. */
export type SourceRecount = {
  usersTotal: number;
  usersImportable: number;
  credential: number;
  google: number;
  identitiesTotal: number;
};

/** Row counts the backup's db-manifest.json recorded for the two tables. */
export type ManifestCounts = { users: number; identities: number };

export type SourceData = {
  /** Where the rows came from, safe to print. */
  label: string;
  /** now() of the source snapshot, Postgres text. */
  snapshotAt: string;
  users: SourceUser[];
  identities: SourceIdentity[];
  recount: SourceRecount | null;
  manifest: ManifestCounts | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidField(value: CopyField | undefined, what: string): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new Error(`${what} is not a uuid. The source has a different column layout.`);
  }
  return value.toLowerCase();
}

/** COPY writes booleans as t / f; `bool::text` gives true / false. */
function boolField(value: CopyField | undefined, what: string): boolean {
  if (value === "t" || value === "true") return true;
  if (value === "f" || value === "false") return false;
  throw new Error(`${what} is not a boolean. The source has a different column layout.`);
}

function textField(value: CopyField | undefined): string | null {
  return value === undefined ? null : value;
}

/** One auth.users row, keyed by column name (COPY file or the live query). */
export function sourceUserFromRecord(r: Record<string, CopyField>, row: number): SourceUser {
  const at = `auth.users row ${row}`;
  return {
    id: uuidField(r.id, `${at}: id`),
    email: textField(r.email),
    encryptedPassword: textField(r.encrypted_password),
    emailConfirmedAt: textField(r.email_confirmed_at),
    rawUserMetaData: textField(r.raw_user_meta_data),
    createdAt: textField(r.created_at),
    updatedAt: textField(r.updated_at),
    deletedAt: textField(r.deleted_at),
    bannedUntil: textField(r.banned_until),
    isSsoUser: boolField(r.is_sso_user, `${at}: is_sso_user`),
    isAnonymous: boolField(r.is_anonymous, `${at}: is_anonymous`),
  };
}

export function sourceIdentityFromRecord(
  r: Record<string, CopyField>,
  row: number,
): SourceIdentity {
  const at = `auth.identities row ${row}`;
  if (typeof r.provider !== "string" || typeof r.provider_id !== "string") {
    throw new Error(
      `${at}: provider / provider_id missing. The source has a different column layout.`,
    );
  }
  return {
    id: uuidField(r.id, `${at}: id`),
    userId: uuidField(r.user_id, `${at}: user_id`),
    provider: r.provider,
    providerId: r.provider_id,
    identityData: textField(r.identity_data),
    createdAt: textField(r.created_at),
    updatedAt: textField(r.updated_at),
  };
}

// ---------------------------------------------------------------------------
// Backup folder (written by backup-prod.cjs)

type BackupManifest = {
  takenAt?: string | null;
  tables?: { schema: string; table: string; rows: number }[];
  errors?: { schema: string; table: string; error: string }[];
};

export type BackupFiles = {
  /** db-manifest.json, or null when the file does not exist. */
  manifestText: string | null;
  /** db/auth.users.copy, or null when missing. */
  usersCopy: Uint8Array | null;
  /** db/auth.identities.copy, or null when missing. */
  identitiesCopy: Uint8Array | null;
};

export function sourceFromBackup(files: BackupFiles, dir: string): SourceData {
  if (files.manifestText === null) {
    throw new Error(
      `${dir} has no db-manifest.json. The backup is unfinished (the manifest is written last), or this is not a backup folder.`,
    );
  }
  let manifest: BackupManifest;
  try {
    manifest = JSON.parse(files.manifestText) as BackupManifest;
  } catch {
    throw new Error(`${dir}/db-manifest.json is not valid JSON.`);
  }
  if (!manifest.takenAt) throw new Error(`${dir}/db-manifest.json has no takenAt.`);
  const rowsOf = (table: string): number => {
    const failed = manifest.errors?.find((e) => e.schema === "auth" && e.table === table);
    if (failed) throw new Error(`The backup skipped auth.${table}: ${failed.error}`);
    const entry = manifest.tables?.find((t) => t.schema === "auth" && t.table === table);
    if (!entry) throw new Error(`The backup's manifest has no auth.${table}.`);
    return Number(entry.rows);
  };
  const manifestCounts = { users: rowsOf("users"), identities: rowsOf("identities") };
  if (files.usersCopy === null) throw new Error(`${dir}/db/auth.users.copy is missing.`);
  if (files.identitiesCopy === null) throw new Error(`${dir}/db/auth.identities.copy is missing.`);

  const users = copyRowsToRecords(
    parseCopyText(files.usersCopy),
    SUPABASE_USERS_COPY_COLUMNS,
    "auth.users.copy",
  ).map((r, i) => sourceUserFromRecord(r, i + 1));
  const identities = copyRowsToRecords(
    parseCopyText(files.identitiesCopy),
    SUPABASE_IDENTITIES_COPY_COLUMNS,
    "auth.identities.copy",
  ).map((r, i) => sourceIdentityFromRecord(r, i + 1));

  return {
    label: `backup ${dir} (snapshot ${manifest.takenAt})`,
    snapshotAt: manifest.takenAt,
    users,
    identities,
    recount: null,
    manifest: manifestCounts,
  };
}

// ---------------------------------------------------------------------------
// Timestamps (Postgres timestamptz text)

export type PgInstant = { seconds: number; micros: number } | "infinity" | "-infinity";

const PG_TIMESTAMPTZ =
  /^(\d{4,})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(?:(Z)|([+-])(\d{2})(?::?(\d{2}))?(?::?(\d{2}))?)$/;

/** Parse timestamptz output text. null when it is not in that form. */
export function parsePgTimestamptz(text: string): PgInstant | null {
  if (text === "infinity" || text === "-infinity") return text;
  const m = PG_TIMESTAMPTZ.exec(text.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s, frac = "", , sign, oh = "0", om = "0", os = "0"] = m;
  const local = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  const offset = sign
    ? (Number(oh) * 3600 + Number(om) * 60 + Number(os)) * (sign === "-" ? -1 : 1)
    : 0;
  return { seconds: local / 1000 - offset, micros: Number(frac.padEnd(6, "0")) };
}

function compareInstants(a: PgInstant, b: PgInstant): number {
  const rank = (x: PgInstant) => (x === "-infinity" ? -1 : x === "infinity" ? 1 : 0);
  if (typeof a === "string" || typeof b === "string") return rank(a) - rank(b);
  return a.seconds !== b.seconds ? a.seconds - b.seconds : a.micros - b.micros;
}

/** Same instant, to the microsecond, whatever offset each side was printed in. */
export function sameInstant(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  const x = parsePgTimestamptz(a);
  const y = parsePgTimestamptz(b);
  if (x === null || y === null) return a === b;
  return compareInstants(x, y) === 0;
}

/** Is `until` later than `now`? An unreadable `until` counts as later (report, don't guess). */
export function isAfter(until: string, now: string): boolean {
  const x = parsePgTimestamptz(until);
  const y = parsePgTimestamptz(now);
  if (x === null || y === null) return true;
  return compareInstants(x, y) > 0;
}

// ---------------------------------------------------------------------------
// Target shapes. Keys are the SQL column names, so a plan row is the
// jsonb_to_recordset payload as it stands.

export const USER_COLUMNS = [
  ["id", "uuid"],
  ["name", "text"],
  ["email", "text"],
  ["email_verified", "boolean"],
  ["intent", "text"],
  ["created_at", "timestamptz"],
  ["updated_at", "timestamptz"],
] as const;

export const ACCOUNT_COLUMNS = [
  ["id", "uuid"],
  ["account_id", "text"],
  ["provider_id", "text"],
  ["user_id", "uuid"],
  ["password", "text"],
  ["created_at", "timestamptz"],
  ["updated_at", "timestamptz"],
] as const;

export type ImportUser = {
  id: string;
  name: string;
  email: string;
  email_verified: boolean;
  intent: string | null;
  created_at: string;
  updated_at: string;
};

export type ImportAccount = {
  id: string;
  account_id: string;
  provider_id: "credential" | "google";
  user_id: string;
  password: string | null;
  created_at: string;
  updated_at: string;
};

// ---------------------------------------------------------------------------
// Mapping helpers

/** Same pattern as lib/auth/password.ts isBcryptHash (a test keeps them equal). */
export const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

/**
 * RFC 4122 name-based (v5, SHA-1) UUID. Imported account rows get ids from
 * their provider and account id, so the rehearsal and the cutover mint the
 * same ids for the same accounts.
 */
export function uuidV5(namespace: string, name: string): string {
  const ns = Buffer.from(namespace.replace(/-/g, ""), "hex");
  if (ns.length !== 16) throw new Error("uuidV5: the namespace must be a uuid.");
  const b = createHash("sha1").update(ns).update(name, "utf8").digest().subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Fixed namespace for imported account ids. Never change it. */
export const ACCOUNT_ID_NAMESPACE = "76637e8a-a426-40e3-9e45-b54ecb7613c0";

export function accountRowId(providerId: string, accountId: string): string {
  return uuidV5(ACCOUNT_ID_NAMESPACE, `${providerId}:${accountId}`);
}

export function normalizeEmail(email: string | null): string | null {
  const e = email?.trim().toLowerCase() ?? "";
  return e === "" ? null : e;
}

function jsonObject(text: string | null): Record<string, unknown> | null {
  if (text === null) return {};
  try {
    const v = JSON.parse(text) as unknown;
    return v !== null && typeof v === "object" && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : {};
  } catch {
    return null;
  }
}

/** user_metadata.name, else full_name; "" when neither is a string. */
export function nameFromMetadata(meta: Record<string, unknown>): string {
  if (typeof meta.name === "string") return meta.name;
  if (typeof meta.full_name === "string") return meta.full_name;
  return "";
}

export function intentFromMetadata(meta: Record<string, unknown>): string | null {
  return typeof meta.intent === "string" && meta.intent !== "" ? meta.intent : null;
}

// ---------------------------------------------------------------------------
// The plan

export type SkipReason = "deleted" | "sso" | "anonymous" | "no-email";

export type ImportPlan = {
  snapshotAt: string;
  /** Every auth.users id in the source, imported or not. */
  sourceUserIds: string[];
  sourceIdentityCount: number;
  users: ImportUser[];
  accounts: ImportAccount[];
  skipped: { id: string; reason: SkipReason }[];
  /** Users whose ban outlasts the snapshot. Imported WITHOUT the ban. */
  bannedActive: string[];
  bannedExpired: number;
  /** Two or more importable users with the same email once lowercased. */
  duplicateEmails: { email: string; ids: string[] }[];
  duplicateAccounts: string[];
  identities: {
    google: number;
    email: number;
    /** Providers haat does not offer, by name. Not imported. */
    other: Record<string, number>;
    /** Identities whose user is not in auth.users. */
    orphan: number;
    /** Identities of skipped users. */
    ofSkippedUsers: number;
    /** Google identities with an empty provider_id. */
    emptySub: number;
    /** Google identities whose identity_data.sub differs from provider_id. */
    subMismatch: number;
  };
  credential: { bcrypt: number; other: number };
  /** Users whose user_metadata JSON could not be read (name / intent left empty). */
  unreadableMetadata: number;
  /** Users with no created_at and/or updated_at in the source. */
  timestampFallbacks: number;
  unverified: number;
  sellerIntent: number;
  /** Imported users with neither a password nor Google: magic link only. */
  magicLinkOnly: number;
};

export function buildImportPlan(
  users: readonly SourceUser[],
  identities: readonly SourceIdentity[],
  opts: { snapshotAt: string },
): ImportPlan {
  if (parsePgTimestamptz(opts.snapshotAt) === null) {
    throw new Error(`The source snapshot time "${opts.snapshotAt}" is not a timestamp.`);
  }
  const plan: ImportPlan = {
    snapshotAt: opts.snapshotAt,
    // Sorted: a COPY file lists rows in storage order, the live query by id.
    sourceUserIds: users.map((u) => u.id).sort(),
    sourceIdentityCount: identities.length,
    users: [],
    accounts: [],
    skipped: [],
    bannedActive: [],
    bannedExpired: 0,
    duplicateEmails: [],
    duplicateAccounts: [],
    identities: {
      google: 0,
      email: 0,
      other: {},
      orphan: 0,
      ofSkippedUsers: 0,
      emptySub: 0,
      subMismatch: 0,
    },
    credential: { bcrypt: 0, other: 0 },
    unreadableMetadata: 0,
    timestampFallbacks: 0,
    unverified: 0,
    sellerIntent: 0,
    magicLinkOnly: 0,
  };

  const imported = new Map<string, ImportUser>();
  const skippedIds = new Set<string>();
  const byEmail = new Map<string, string[]>();

  for (const u of [...users].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const email = normalizeEmail(u.email);
    const reason: SkipReason | null = u.deletedAt
      ? "deleted"
      : u.isSsoUser
        ? "sso"
        : u.isAnonymous
          ? "anonymous"
          : email === null
            ? "no-email"
            : null;
    if (u.bannedUntil !== null) {
      if (isAfter(u.bannedUntil, opts.snapshotAt)) plan.bannedActive.push(u.id);
      else plan.bannedExpired++;
    }
    if (reason !== null || email === null) {
      plan.skipped.push({ id: u.id, reason: reason ?? "no-email" });
      skippedIds.add(u.id);
      continue;
    }

    const meta = jsonObject(u.rawUserMetaData);
    if (meta === null) plan.unreadableMetadata++;
    const createdAt = u.createdAt ?? u.updatedAt ?? opts.snapshotAt;
    const updatedAt = u.updatedAt ?? createdAt;
    if (u.createdAt === null || u.updatedAt === null) plan.timestampFallbacks++;

    const row: ImportUser = {
      id: u.id,
      name: nameFromMetadata(meta ?? {}),
      email,
      email_verified: u.emailConfirmedAt !== null,
      intent: intentFromMetadata(meta ?? {}),
      created_at: createdAt,
      updated_at: updatedAt,
    };
    imported.set(u.id, row);
    plan.users.push(row);
    byEmail.set(email, [...(byEmail.get(email) ?? []), u.id]);
    if (!row.email_verified) plan.unverified++;
    if (row.intent === "seller") plan.sellerIntent++;

    if (u.encryptedPassword !== null && u.encryptedPassword !== "") {
      if (BCRYPT_HASH.test(u.encryptedPassword)) plan.credential.bcrypt++;
      else plan.credential.other++;
      plan.accounts.push({
        id: accountRowId("credential", u.id),
        account_id: u.id,
        provider_id: "credential",
        user_id: u.id,
        password: u.encryptedPassword,
        created_at: createdAt,
        updated_at: updatedAt,
      });
    }
  }

  for (const [email, ids] of byEmail) {
    if (ids.length > 1) plan.duplicateEmails.push({ email: redactEmail(email), ids });
  }

  const sourceIds = new Set(plan.sourceUserIds);
  const seenGoogle = new Set<string>();
  for (const i of [...identities].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (!sourceIds.has(i.userId)) {
      plan.identities.orphan++;
      continue;
    }
    if (skippedIds.has(i.userId)) {
      plan.identities.ofSkippedUsers++;
      continue;
    }
    if (i.provider === "email") {
      plan.identities.email++;
      continue;
    }
    if (i.provider !== "google") {
      plan.identities.other[i.provider] = (plan.identities.other[i.provider] ?? 0) + 1;
      continue;
    }
    if (i.providerId === "") {
      plan.identities.emptySub++;
      continue;
    }
    const data = jsonObject(i.identityData);
    if (data && typeof data.sub === "string" && data.sub !== i.providerId) {
      plan.identities.subMismatch++;
    }
    if (seenGoogle.has(i.providerId)) {
      plan.duplicateAccounts.push(`google:${redactId(i.providerId)}`);
      continue;
    }
    seenGoogle.add(i.providerId);
    plan.identities.google++;
    const user = imported.get(i.userId);
    if (!user) continue; // unreachable: every non-skipped source user was imported
    const createdAt = i.createdAt ?? user.created_at;
    plan.accounts.push({
      id: accountRowId("google", i.providerId),
      account_id: i.providerId,
      provider_id: "google",
      user_id: i.userId,
      password: null,
      created_at: createdAt,
      updated_at: i.updatedAt ?? createdAt,
    });
  }

  plan.accounts.sort((a, b) =>
    a.provider_id !== b.provider_id
      ? a.provider_id < b.provider_id
        ? -1
        : 1
      : a.account_id < b.account_id
        ? -1
        : a.account_id > b.account_id
          ? 1
          : 0,
  );
  const withAccount = new Set(plan.accounts.map((a) => a.user_id));
  plan.magicLinkOnly = plan.users.filter((u) => !withAccount.has(u.id)).length;
  return plan;
}

export function plannedByProvider(plan: ImportPlan): { credential: number; google: number } {
  return {
    credential: plan.accounts.filter((a) => a.provider_id === "credential").length,
    google: plan.accounts.filter((a) => a.provider_id === "google").length,
  };
}

// ---------------------------------------------------------------------------
// Redaction: nothing printed may contain a hash or a full email address.

export function redactEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf(".");
  const tld = dot > 0 ? domain.slice(dot) : "";
  return `${local[0]}***@${domain[0] ?? ""}***${tld}`;
}

export function redactName(name: string): string {
  return name === "" ? "(none)" : `${[...name][0]}*** (${[...name].length} chars)`;
}

export function redactId(value: string): string {
  return `${value.slice(0, 2)}*** (${value.length} chars)`;
}

/** Algorithm and cost only, never the hash. */
export function describePassword(hash: string | null): string {
  if (hash === null) return "none";
  if (BCRYPT_HASH.test(hash)) return `bcrypt ${hash.slice(0, 3)} cost ${hash.slice(4, 6)}`;
  return `not bcrypt (${hash.length} chars)`;
}

/** Up to `n` redacted samples, preferring password+Google, password-only, Google-only. */
export function sampleLines(plan: ImportPlan, n = 3): string[] {
  const byUser = new Map<string, ImportAccount[]>();
  for (const a of plan.accounts) byUser.set(a.user_id, [...(byUser.get(a.user_id) ?? []), a]);
  const kinds = (u: ImportUser) => new Set((byUser.get(u.id) ?? []).map((a) => a.provider_id));
  const picks: ImportUser[] = [];
  const want = [
    (k: Set<string>) => k.has("credential") && k.has("google"),
    (k: Set<string>) => k.has("credential") && !k.has("google"),
    (k: Set<string>) => !k.has("credential") && k.has("google"),
  ];
  for (const test of want) {
    const u = plan.users.find((x) => !picks.includes(x) && test(kinds(x)));
    if (u && picks.length < n) picks.push(u);
  }
  for (const u of plan.users) {
    if (picks.length >= n) break;
    if (!picks.includes(u)) picks.push(u);
  }
  return picks.flatMap((u, i) => {
    const accounts = (byUser.get(u.id) ?? []).map((a) =>
      a.provider_id === "credential"
        ? `credential (${describePassword(a.password)}, account_id = user id)`
        : `google (sub ${redactId(a.account_id)})`,
    );
    return [
      `  ${i + 1}. id ${u.id.slice(0, 8)}...  email ${redactEmail(u.email)}  verified ${u.email_verified ? "yes" : "no"}  name ${redactName(u.name)}  intent ${u.intent ?? "-"}`,
      `     created ${u.created_at}  updated ${u.updated_at}`,
      `     accounts: ${accounts.length > 0 ? accounts.join(", ") : "none (magic link only)"}`,
    ];
  });
}

// ---------------------------------------------------------------------------
// Arguments and config

export type ImportArgs =
  | { help: true }
  | {
      help: false;
      envPath: string;
      dryRun: boolean;
      backupDir: string | null;
      verbose: boolean;
    };

const IMPORT_FLAGS = new Set(["env", "dry-run", "from-backup", "verbose", "help"]);
const IMPORT_SWITCHES = ["dry-run", "verbose", "help"];

export function parseImportArgs(argv: readonly string[]): ImportArgs {
  const { command, flags, rest } = parseArgs(argv);
  if (flags.help === true) return { help: true };
  const stray = command ?? rest[0];
  if (stray !== undefined)
    throw new Error(`Unexpected argument "${stray}". import-auth takes only options.`);
  for (const key of Object.keys(flags)) {
    if (!IMPORT_FLAGS.has(key)) throw new Error(`Unknown option --${key}.`);
  }
  for (const key of IMPORT_SWITCHES) {
    // "--dry-run=no" must never mean "write".
    if (flags[key] !== undefined && flags[key] !== true)
      throw new Error(`--${key} takes no value.`);
  }
  const envPath = stringFlag(flags.env);
  if (!envPath) {
    throw new Error("--env <file> is required (copy scripts/aws/env.example to .env.aws).");
  }
  if ((envPath.split(/[\\/]/).pop() ?? "").toLowerCase() === ".env.local") {
    throw new Error("Refusing to run with .env.local (production). Use a separate .env.aws file.");
  }
  if (flags["from-backup"] !== undefined && !stringFlag(flags["from-backup"])) {
    throw new Error("--from-backup needs a folder.");
  }
  return {
    help: false,
    envPath,
    dryRun: flags["dry-run"] === true,
    backupDir: stringFlag(flags["from-backup"]) ?? null,
    verbose: flags.verbose === true,
  };
}

export type ImportConfig = {
  source: { kind: "db"; url: string } | { kind: "backup"; dir: string };
  /** null only in a dry run without TARGET_DATABASE_URL. */
  target: string | null;
};

/**
 * Pick source and target from the env file and refuse unsafe pairs: a
 * Supabase host as target, or source and target on the same host (any port).
 * Runs before any connection, in dry runs too.
 */
export function resolveImportConfig(
  env: EnvMap,
  opts: { dryRun: boolean; backupDir: string | null },
): ImportConfig {
  const target = env.TARGET_DATABASE_URL ?? null;
  if (!opts.dryRun && !target)
    throw new Error("import-auth needs TARGET_DATABASE_URL in the env file.");
  const sourceUrl = env.SOURCE_DATABASE_URL ?? null;
  if (!opts.backupDir && !sourceUrl) {
    throw new Error(
      "import-auth needs SOURCE_DATABASE_URL in the env file (or --from-backup <dir>).",
    );
  }
  if (sourceUrl) parseDbUrl(sourceUrl);
  if (target) {
    assertSafeTargets({ source: sourceUrl ?? undefined, targets: [target] });
    if (sourceUrl && parseDbUrl(sourceUrl).host === parseDbUrl(target).host) {
      throw new Error(
        `Refusing: SOURCE_DATABASE_URL and TARGET_DATABASE_URL are on the same host (${parseDbUrl(target).host}). Nothing was read or written.`,
      );
    }
  }
  return {
    source: opts.backupDir
      ? { kind: "backup", dir: opts.backupDir }
      : { kind: "db", url: sourceUrl as string },
    target,
  };
}

// ---------------------------------------------------------------------------
// Pre-write check: emails already taken on the target by another id

export type TargetUserKey = { id: string; email: string };

/**
 * Target accounts that hold an imported email under a different id (for
 * example a test sign-up on the rehearsal copy). The unique email index
 * would refuse the import; this names them first.
 */
export function emailConflicts(
  planned: readonly ImportUser[],
  target: readonly TargetUserKey[],
): { email: string; importId: string; targetId: string }[] {
  const byEmail = new Map(target.map((t) => [t.email.trim().toLowerCase(), t.id]));
  const out: { email: string; importId: string; targetId: string }[] = [];
  for (const u of planned) {
    const holder = byEmail.get(u.email);
    if (holder !== undefined && holder !== u.id) {
      out.push({ email: redactEmail(u.email), importId: u.id, targetId: holder });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Verification

export type RowCheck = {
  expected: number;
  matched: number;
  missing: string[];
  /** Key and the names of the fields that differ (never their values). */
  different: { key: string; fields: string[] }[];
  /** Target rows the import did not plan. */
  extra: string[];
};

function compareRows<T extends Record<string, unknown>>(
  planned: readonly T[],
  target: readonly T[],
  key: (row: T) => string,
  fields: readonly (keyof T & string)[],
): RowCheck {
  const onTarget = new Map(target.map((r) => [key(r), r]));
  const plannedKeys = new Set(planned.map(key));
  const result: RowCheck = {
    expected: planned.length,
    matched: 0,
    missing: [],
    different: [],
    extra: [...onTarget.keys()].filter((k) => !plannedKeys.has(k)),
  };
  for (const p of planned) {
    const k = key(p);
    const t = onTarget.get(k);
    if (!t) {
      result.missing.push(k);
      continue;
    }
    const diff = fields.filter((f) =>
      f === "created_at" || f === "updated_at"
        ? !sameInstant(p[f] as string | null, t[f] as string | null)
        : p[f] !== t[f],
    );
    if (diff.length > 0) result.different.push({ key: k, fields: diff });
    else result.matched++;
  }
  return result;
}

export function compareUsers(
  planned: readonly ImportUser[],
  target: readonly ImportUser[],
): RowCheck {
  return compareRows(planned, target, (u) => u.id, [
    "name",
    "email",
    "email_verified",
    "intent",
    "created_at",
    "updated_at",
  ]);
}

/** Accounts match by provider + account id; their row id may differ (rows Better Auth made). */
export function compareAccounts(
  planned: readonly ImportAccount[],
  target: readonly ImportAccount[],
): RowCheck {
  return compareRows(planned, target, (a) => `${a.provider_id}:${a.account_id}`, [
    "user_id",
    "password",
    "created_at",
    "updated_at",
  ]);
}

export type ProfileCheck = {
  profiles: number;
  /** Profiles whose id is a Supabase auth user. */
  withSourceAccount: number;
  covered: number;
  /** Profiles of imported users with no auth_users row: a failed import. */
  missing: string[];
  /** Profiles of users the import skipped (deleted, SSO, ...). */
  missingSkipped: string[];
  /** Legacy profiles with no Supabase account at all; they cannot sign in today either. */
  withoutSourceAccount: number;
  /** Imported users with no profile yet; ensureProfile creates it at sign-in. */
  authWithoutProfile: number;
  /**
   * Of those, the ones ensureProfile can never create: another profile row
   * already holds the same email (public.users.email is unique, and the
   * insert skips on conflict), so they would loop between /login and the
   * page they wanted. Needs a manual fix.
   */
  blockedByEmail: string[];
};

export function checkProfiles(
  profileIds: readonly string[],
  plan: ImportPlan,
  targetAuthIds: ReadonlySet<string>,
  /** public.users email → id, for the rows that have an email. */
  profileEmailOwner: ReadonlyMap<string, string> = new Map(),
): ProfileCheck {
  const sourceIds = new Set(plan.sourceUserIds);
  const skipped = new Set(plan.skipped.map((s) => s.id));
  const profiles = new Set(profileIds);
  const out: ProfileCheck = {
    profiles: profiles.size,
    withSourceAccount: 0,
    covered: 0,
    missing: [],
    missingSkipped: [],
    withoutSourceAccount: 0,
    authWithoutProfile: 0,
    blockedByEmail: [],
  };
  for (const u of plan.users) {
    if (profiles.has(u.id)) continue;
    out.authWithoutProfile++;
    // ensureProfile inserts the auth email as is (the import lowercased it).
    const holder = profileEmailOwner.get(u.email);
    if (holder !== undefined && holder !== u.id) out.blockedByEmail.push(u.id);
  }
  for (const id of profiles) {
    if (!sourceIds.has(id)) {
      out.withoutSourceAccount++;
      continue;
    }
    out.withSourceAccount++;
    if (targetAuthIds.has(id)) out.covered++;
    else if (skipped.has(id)) out.missingSkipped.push(id);
    else out.missing.push(id);
  }
  return out;
}

function listSome(items: readonly string[], max = 5): string {
  const shown = items.slice(0, max).join(", ");
  return items.length > max ? `${shown}, +${items.length - max} more` : shown;
}

/** Checks on the source alone: run before any write, and in dry runs. */
export function sourceChecks(plan: ImportPlan, source: SourceData): CheckResult[] {
  const results: CheckResult[] = [];
  const planned = plannedByProvider(plan);
  if (source.recount) {
    const r = source.recount;
    const pairs: [string, number, number][] = [
      ["auth.users rows", r.usersTotal, plan.sourceUserIds.length],
      ["auth.identities rows", r.identitiesTotal, plan.sourceIdentityCount],
      ["importable users", r.usersImportable, plan.users.length],
      ["credential accounts", r.credential, planned.credential],
      ["google accounts", r.google, planned.google],
    ];
    const off = pairs.filter(([, a, b]) => a !== b);
    results.push({
      check: "source recount",
      status: off.length === 0 ? "GO" : "NO-GO",
      detail:
        off.length === 0
          ? "the source's own counts match the rows read"
          : off.map(([what, a, b]) => `${what}: source says ${a}, read ${b}`).join("; "),
    });
  }
  if (source.manifest) {
    const m = source.manifest;
    const ok = m.users === plan.sourceUserIds.length && m.identities === plan.sourceIdentityCount;
    results.push({
      check: "backup manifest",
      status: ok ? "GO" : "NO-GO",
      detail: `manifest: ${m.users} users, ${m.identities} identities; parsed: ${plan.sourceUserIds.length}, ${plan.sourceIdentityCount}`,
    });
  }
  results.push({
    check: "unique emails",
    status:
      plan.duplicateEmails.length === 0 && plan.duplicateAccounts.length === 0 ? "GO" : "NO-GO",
    detail:
      plan.duplicateEmails.length === 0 && plan.duplicateAccounts.length === 0
        ? "no two imported users share an email or a Google account"
        : [
            ...plan.duplicateEmails.map((d) => `${d.email} on ${d.ids.join(" + ")}`),
            ...plan.duplicateAccounts.map((d) => `duplicate ${d}`),
          ].join("; "),
  });
  const reasons = new Map<string, number>();
  for (const s of plan.skipped) reasons.set(s.reason, (reasons.get(s.reason) ?? 0) + 1);
  results.push({
    check: "skipped users",
    status: plan.skipped.length === 0 ? "GO" : "WARN",
    detail:
      plan.skipped.length === 0
        ? "none"
        : `${plan.skipped.length} not imported (${[...reasons].map(([r, n]) => `${r} ${n}`).join(", ")}): ${listSome(plan.skipped.map((s) => s.id))}`,
  });
  results.push({
    check: "bans",
    status: plan.bannedActive.length === 0 ? "GO" : "WARN",
    detail:
      plan.bannedActive.length === 0
        ? `no active bans${plan.bannedExpired > 0 ? ` (${plan.bannedExpired} expired)` : ""}`
        : `${plan.bannedActive.length} active ban(s) NOT carried (auth_users has no ban column): ${listSome(plan.bannedActive)}`,
  });
  results.push({
    check: "password hashes",
    status: plan.credential.other === 0 ? "GO" : "WARN",
    detail:
      plan.credential.other === 0
        ? `${plan.credential.bcrypt} bcrypt`
        : `${plan.credential.bcrypt} bcrypt, ${plan.credential.other} not bcrypt (those users must use a magic link)`,
  });
  const id = plan.identities;
  const otherProviders = Object.entries(id.other);
  const oddities = [
    id.orphan > 0 ? `${id.orphan} with no user` : "",
    id.emptySub > 0 ? `${id.emptySub} Google with an empty sub` : "",
    id.subMismatch > 0 ? `${id.subMismatch} Google whose identity_data.sub differs` : "",
    otherProviders.length > 0
      ? `not offered by haat: ${otherProviders.map(([p, n]) => `${p} ${n}`).join(", ")}`
      : "",
    plan.unreadableMetadata > 0 ? `${plan.unreadableMetadata} users with unreadable metadata` : "",
  ].filter(Boolean);
  results.push({
    check: "identities",
    status: oddities.length === 0 ? "GO" : "WARN",
    detail: `google ${id.google}, email ${id.email} (not needed), of skipped users ${id.ofSkippedUsers}${oddities.length > 0 ? `; ${oddities.join("; ")}` : ""}`,
  });
  return results;
}

export type TargetSnapshot = {
  users: ImportUser[];
  accounts: ImportAccount[];
  /** count(*) of auth_users, computed by the target. */
  userCount: number;
  /** count(*) of auth_accounts per provider_id, computed by the target. */
  byProvider: Record<string, number>;
  /** public.users ids; null when the table does not exist. */
  profileIds: string[] | null;
  /** public.users email → id (rows with an email). Absent: not checked. */
  profileEmailOwner?: ReadonlyMap<string, string>;
};

export function verifyTarget(plan: ImportPlan, target: TargetSnapshot): CheckResult[] {
  const results: CheckResult[] = [];
  const rowResult = (what: string, c: RowCheck, redact: (k: string) => string): CheckResult => {
    const fields = [...new Set(c.different.flatMap((d) => d.fields))];
    const ok = c.missing.length === 0 && c.different.length === 0;
    return {
      check: what,
      status: ok ? "GO" : "NO-GO",
      detail: ok
        ? `${c.matched}/${c.expected} identical`
        : [
            c.missing.length > 0
              ? `${c.missing.length} missing: ${listSome(c.missing.map(redact))}`
              : "",
            c.different.length > 0
              ? `${c.different.length} different (${fields.join(", ")}): ${listSome(c.different.map((d) => redact(d.key)))}`
              : "",
          ]
            .filter(Boolean)
            .join("; "),
    };
  };
  const users = compareUsers(plan.users, target.users);
  const accounts = compareAccounts(plan.accounts, target.accounts);
  const redactAccountKey = (k: string) => {
    const [provider, ...rest] = k.split(":");
    const id = rest.join(":");
    return provider === "credential" ? `credential:${id}` : `${provider}:${redactId(id)}`;
  };
  results.push(rowResult("auth_users rows", users, (k) => k));
  results.push(rowResult("auth_accounts rows", accounts, redactAccountKey));

  const planned = plannedByProvider(plan);
  const extraUsers = target.userCount - plan.users.length;
  results.push({
    check: "users count",
    status: target.userCount === plan.users.length ? "GO" : "NO-GO",
    detail:
      target.userCount === plan.users.length
        ? `${target.userCount} on the target = ${plan.users.length} planned`
        : `${target.userCount} on the target, ${plan.users.length} planned${extraUsers > 0 ? ` (${extraUsers} not from Supabase: run migrate.ts copy-db --yes --reset-target-only, then import again)` : ""}`,
  });
  for (const provider of ["credential", "google"] as const) {
    const have = target.byProvider[provider] ?? 0;
    const want = planned[provider];
    results.push({
      check: `${provider} count`,
      status: have === want ? "GO" : "NO-GO",
      detail: `${have} on the target, ${want} planned`,
    });
  }
  const otherOnTarget = Object.entries(target.byProvider).filter(
    ([p, n]) => p !== "credential" && p !== "google" && n > 0,
  );
  if (otherOnTarget.length > 0) {
    results.push({
      check: "other providers",
      status: "NO-GO",
      detail: `on the target but not from Supabase: ${otherOnTarget.map(([p, n]) => `${p} ${n}`).join(", ")}`,
    });
  }

  if (target.profileIds === null) {
    results.push({
      check: "profiles",
      status: "NO-GO",
      detail: "public.users does not exist on the target (run migrate.ts schema and copy-db first)",
    });
  } else {
    const p = checkProfiles(
      target.profileIds,
      plan,
      new Set(target.users.map((u) => u.id)),
      target.profileEmailOwner,
    );
    const facts = `${p.covered}/${p.withSourceAccount} profiles with a Supabase account have one; ${p.withoutSourceAccount} legacy profile(s) have no account (as today); ${p.authWithoutProfile - p.blockedByEmail.length} account(s) get a profile at first sign-in`;
    const warnings = [
      p.missingSkipped.length > 0
        ? `${p.missingSkipped.length} belong to skipped users: ${listSome(p.missingSkipped)}`
        : "",
      p.blockedByEmail.length > 0
        ? `${p.blockedByEmail.length} account(s) can never get a profile, because another profile already holds the same email (align that profile's id, or clear its email, by hand): ${listSome(p.blockedByEmail)}`
        : "",
    ].filter(Boolean);
    results.push({
      check: "profiles",
      status: p.missing.length > 0 ? "NO-GO" : warnings.length > 0 ? "WARN" : "GO",
      detail:
        p.missing.length > 0
          ? `${p.missing.length} profile(s) of imported users have no auth_users row: ${listSome(p.missing)}`
          : [facts, ...warnings].join("; "),
    });
  }
  return results;
}

/** Users / credential / google, side by side. "-" where a side was not read. */
export function countsTable(
  plan: ImportPlan,
  recount: SourceRecount | null,
  target: Pick<TargetSnapshot, "userCount" | "byProvider"> | null,
): string {
  const planned = plannedByProvider(plan);
  const cell = (v: number | undefined) => (v === undefined ? "-" : String(v));
  return formatTable(
    ["Count", "Source", "Planned", "Target"],
    [
      ["users", cell(recount?.usersImportable), String(plan.users.length), cell(target?.userCount)],
      [
        "credential",
        cell(recount?.credential),
        String(planned.credential),
        cell(target ? (target.byProvider.credential ?? 0) : undefined),
      ],
      [
        "google",
        cell(recount?.google),
        String(planned.google),
        cell(target ? (target.byProvider.google ?? 0) : undefined),
      ],
    ],
  );
}

// ---------------------------------------------------------------------------
// SQL. Values never appear in the text: each table's rows go as ONE text
// parameter holding a JSON array, expanded by jsonb_to_recordset. That keeps
// postgres.js's own serializers out of it (they would turn a timestamptz
// parameter into a JS Date and drop the microseconds).

/** Source reads: every value as text, booleans included (true / false). */
export const SOURCE_USERS_SQL = `SELECT id::text AS id, email::text AS email,
  encrypted_password::text AS encrypted_password,
  email_confirmed_at::text AS email_confirmed_at,
  raw_user_meta_data::text AS raw_user_meta_data,
  created_at::text AS created_at, updated_at::text AS updated_at,
  deleted_at::text AS deleted_at, banned_until::text AS banned_until,
  is_sso_user::text AS is_sso_user, is_anonymous::text AS is_anonymous
FROM auth.users ORDER BY id`;

export const SOURCE_IDENTITIES_SQL = `SELECT id::text AS id, user_id::text AS user_id,
  provider, provider_id, identity_data::text AS identity_data,
  created_at::text AS created_at, updated_at::text AS updated_at
FROM auth.identities ORDER BY id`;

/**
 * The same counts, computed by the source in SQL rather than by the mapping.
 * The importable rule mirrors buildImportPlan's skip rules.
 */
export const SOURCE_RECOUNT_SQL = `WITH u AS (
  SELECT id, encrypted_password,
    (deleted_at IS NULL AND NOT is_sso_user AND NOT is_anonymous
      AND nullif(btrim(email), '') IS NOT NULL) AS importable
  FROM auth.users
)
SELECT
  (SELECT count(*) FROM u)::int AS users_total,
  (SELECT count(*) FROM u WHERE importable)::int AS users_importable,
  (SELECT count(*) FROM u WHERE importable AND coalesce(encrypted_password, '') <> '')::int AS credential,
  (SELECT count(*) FROM auth.identities i JOIN u ON u.id = i.user_id
    WHERE u.importable AND i.provider = 'google' AND i.provider_id <> '')::int AS google,
  (SELECT count(*) FROM auth.identities)::int AS identities_total`;

export function sourceRecountFromRow(row: Record<string, unknown>): SourceRecount {
  return {
    usersTotal: Number(row.users_total),
    usersImportable: Number(row.users_importable),
    credential: Number(row.credential),
    google: Number(row.google),
    identitiesTotal: Number(row.identities_total),
  };
}

function recordDef(columns: ReadonlyArray<readonly [string, string]>): string {
  return columns.map(([name, type]) => `${name} ${type}`).join(", ");
}

function names(columns: ReadonlyArray<readonly [string, string]>, prefix = ""): string {
  return columns.map(([name]) => `${prefix}${name}`).join(", ");
}

function upsertSql(
  table: string,
  columns: ReadonlyArray<readonly [string, string]>,
  conflict: readonly string[],
): string {
  const updated = columns.filter(([n]) => n !== "id" && !conflict.includes(n));
  return [
    `INSERT INTO public.${table} AS t (${names(columns)})`,
    `SELECT ${names(columns, "r.")}`,
    `FROM jsonb_to_recordset($1::text::jsonb) AS r(${recordDef(columns)})`,
    `ON CONFLICT (${conflict.join(", ")}) DO UPDATE SET ${updated.map(([n]) => `${n} = excluded.${n}`).join(", ")}`,
    `WHERE (${names(updated, "t.")}) IS DISTINCT FROM (${names(updated, "excluded.")})`,
    "RETURNING (t.xmax = 0) AS inserted",
  ].join("\n");
}

/** Upsert by primary key. Unchanged rows are not rewritten (and not returned). */
export const UPSERT_USERS_SQL = upsertSql("auth_users", USER_COLUMNS, ["id"]);

/**
 * Upsert by the identity (provider_id, account_id), which has its own unique
 * index: a row Better Auth made on the rehearsal copy for the same identity
 * is updated in place (keeping its id) rather than colliding with it. New
 * rows get the deterministic id from accountRowId.
 */
export const UPSERT_ACCOUNTS_SQL = upsertSql("auth_accounts", ACCOUNT_COLUMNS, [
  "provider_id",
  "account_id",
]);

export const TARGET_TABLES_SQL = `SELECT to_regclass('public.auth_users') IS NOT NULL AS auth_users,
  to_regclass('public.auth_accounts') IS NOT NULL AS auth_accounts,
  to_regclass('public.auth_sessions') IS NOT NULL AS auth_sessions,
  to_regclass('public.users') IS NOT NULL AS profiles`;

export const TARGET_SESSION_COUNT_SQL = "SELECT count(*)::int AS n FROM public.auth_sessions";

/**
 * Why the target must not be imported into, or null. The upserts put every
 * row back to the Supabase snapshot, so once the app has run on the target
 * a re-run would revert password changes and bcrypt upgrades, un-confirm
 * emails and restore credentials a magic link removed. Any session row means
 * someone has signed in there.
 */
export function liveTargetReason(sessionCount: number): string | null {
  return sessionCount > 0
    ? `auth_sessions holds ${sessionCount} session(s): the app has signed people in on the target, and an import would overwrite what they changed`
    : null;
}

/** Blocks sign-ups and sign-ins that write, for the few seconds the import takes. */
export const TARGET_LOCK_SQL =
  "LOCK TABLE public.auth_users, public.auth_accounts IN SHARE ROW EXCLUSIVE MODE";

export const TARGET_USERS_SQL = `SELECT id::text AS id, name, email, email_verified, intent,
  created_at::text AS created_at, updated_at::text AS updated_at
FROM public.auth_users ORDER BY id`;

export const TARGET_ACCOUNTS_SQL = `SELECT id::text AS id, account_id, provider_id, user_id::text AS user_id,
  password, created_at::text AS created_at, updated_at::text AS updated_at
FROM public.auth_accounts ORDER BY provider_id, account_id`;

export const TARGET_USER_COUNT_SQL = "SELECT count(*)::int AS n FROM public.auth_users";

export const TARGET_PROVIDER_COUNTS_SQL =
  "SELECT provider_id, count(*)::int AS n FROM public.auth_accounts GROUP BY provider_id ORDER BY provider_id";

export const TARGET_PROFILES_SQL = "SELECT id::text AS id, email FROM public.users";
