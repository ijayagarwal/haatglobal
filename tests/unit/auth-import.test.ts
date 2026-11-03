// @vitest-environment node
import { describe, expect, it } from "vitest";
import { authUserFromSupabase } from "@/lib/auth/auth-user";
import { isBcryptHash } from "@/lib/auth/password";
import {
  ACCOUNT_COLUMNS,
  accountRowId,
  BCRYPT_HASH,
  buildImportPlan,
  compareAccounts,
  compareUsers,
  countsTable,
  emailConflicts,
  type ImportPlan,
  intentFromMetadata,
  isAfter,
  liveTargetReason,
  nameFromMetadata,
  normalizeEmail,
  parseImportArgs,
  parsePgTimestamptz,
  redactEmail,
  resolveImportConfig,
  SOURCE_IDENTITIES_SQL,
  SOURCE_RECOUNT_SQL,
  SOURCE_USERS_SQL,
  type SourceData,
  type SourceIdentity,
  type SourceUser,
  SUPABASE_IDENTITIES_COPY_COLUMNS,
  SUPABASE_USERS_COPY_COLUMNS,
  sameInstant,
  sampleLines,
  sourceChecks,
  sourceFromBackup,
  sourceIdentityFromRecord,
  sourceUserFromRecord,
  TARGET_ACCOUNTS_SQL,
  TARGET_PROFILES_SQL,
  TARGET_SESSION_COUNT_SQL,
  TARGET_TABLES_SQL,
  TARGET_USERS_SQL,
  type TargetSnapshot,
  UPSERT_ACCOUNTS_SQL,
  UPSERT_USERS_SQL,
  USER_COLUMNS,
  uuidV5,
  verifyTarget,
} from "@/scripts/aws/lib/auth-mapping";
import { type CopyField, encodeCopyText } from "@/scripts/aws/lib/copy-text";

const SNAP = "2026-11-03 18:00:00.123456+00";
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const hash = (c: string) => `$2a$10$${c.repeat(53)}`;

function user(n: number, over: Partial<SourceUser> = {}): SourceUser {
  return {
    id: uid(n),
    email: `user${n}@example.com`,
    encryptedPassword: hash(String.fromCharCode(97 + (n % 26))),
    emailConfirmedAt: "2025-01-01 00:00:00+00",
    rawUserMetaData: "{}",
    createdAt: "2025-01-01 00:00:00.000001+00",
    updatedAt: "2025-01-02 00:00:00+00",
    deletedAt: null,
    bannedUntil: null,
    isSsoUser: false,
    isAnonymous: false,
    ...over,
  };
}

function identity(
  n: number,
  userN: number,
  provider: string,
  providerId: string,
  over: Partial<SourceIdentity> = {},
): SourceIdentity {
  return {
    id: uid(1000 + n),
    userId: uid(userN),
    provider,
    providerId,
    identityData: JSON.stringify({ sub: providerId }),
    createdAt: "2025-03-01 00:00:00.25+00",
    updatedAt: "2025-03-02 00:00:00+00",
    ...over,
  };
}

const plan = (users: SourceUser[], identities: SourceIdentity[] = []) =>
  buildImportPlan(users, identities, { snapshotAt: SNAP });

/** Target state equal to the plan: what a successful import leaves behind. */
function targetFor(p: ImportPlan, profileIds: string[] | null = []): TargetSnapshot {
  const byProvider: Record<string, number> = {};
  for (const a of p.accounts) byProvider[a.provider_id] = (byProvider[a.provider_id] ?? 0) + 1;
  return {
    users: p.users.map((u) => ({ ...u })),
    accounts: p.accounts.map((a) => ({ ...a })),
    userCount: p.users.length,
    byProvider,
    profileIds,
  };
}

const status = (results: { check: string; status: string }[], check: string) =>
  results.find((r) => r.check === check)?.status;

describe("Supabase column layout", () => {
  it("lists auth.users as COPY writes it: 34 columns, no generated confirmed_at", () => {
    expect(SUPABASE_USERS_COPY_COLUMNS).toHaveLength(34);
    expect(new Set(SUPABASE_USERS_COPY_COLUMNS).size).toBe(34);
    expect(SUPABASE_USERS_COPY_COLUMNS).not.toContain("confirmed_at");
    for (const c of [
      "id",
      "email",
      "encrypted_password",
      "email_confirmed_at",
      "raw_user_meta_data",
      "created_at",
      "updated_at",
      "deleted_at",
      "banned_until",
      "is_sso_user",
      "is_anonymous",
    ]) {
      expect(SUPABASE_USERS_COPY_COLUMNS).toContain(c);
      // The live query returns the same names, so one reader serves both.
      expect(SOURCE_USERS_SQL).toContain(` AS ${c}`);
    }
  });

  it("lists auth.identities: 8 columns, no generated email", () => {
    expect(SUPABASE_IDENTITIES_COPY_COLUMNS).toHaveLength(8);
    expect(SUPABASE_IDENTITIES_COPY_COLUMNS).not.toContain("email");
    for (const c of ["id", "user_id", "provider", "provider_id", "identity_data", "created_at"]) {
      expect(SUPABASE_IDENTITIES_COPY_COLUMNS).toContain(c);
    }
  });

  it("reads only the auth schema on the source", () => {
    expect(SOURCE_USERS_SQL).toContain("FROM auth.users");
    expect(SOURCE_IDENTITIES_SQL).toContain("FROM auth.identities");
    expect(SOURCE_RECOUNT_SQL).toContain(
      "deleted_at IS NULL AND NOT is_sso_user AND NOT is_anonymous",
    );
  });
});

describe("source records", () => {
  it("reads booleans written as t/f (COPY) or true/false (::text), and lowercases ids", () => {
    const base = {
      id: uid(1).toUpperCase(),
      email: "a@b.co",
      is_sso_user: "t",
      is_anonymous: "false",
    };
    const u = sourceUserFromRecord(base, 1);
    expect(u).toMatchObject({ id: uid(1), isSsoUser: true, isAnonymous: false, deletedAt: null });
  });

  it("refuses a row from another column layout", () => {
    expect(() =>
      sourceUserFromRecord({ id: "authenticated", is_sso_user: "f", is_anonymous: "f" }, 3),
    ).toThrow(/auth\.users row 3: id is not a uuid.*different column layout/);
    expect(() =>
      sourceUserFromRecord({ id: uid(1), is_sso_user: "2025-01-01", is_anonymous: "f" }, 1),
    ).toThrow(/is_sso_user is not a boolean/);
    expect(() => sourceIdentityFromRecord({ id: uid(1), user_id: uid(2) }, 1)).toThrow(
      /provider \/ provider_id missing/,
    );
  });
});

describe("helpers", () => {
  it("lowercases and trims emails; blank is none", () => {
    expect(normalizeEmail("  Asha.Rao@Example.COM ")).toBe("asha.rao@example.com");
    expect(normalizeEmail("   ")).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
  });

  it("reads name and intent exactly as Supabase mode does (lib/auth/auth-user.ts)", () => {
    const metas: Record<string, unknown>[] = [
      { name: "Asha" },
      { full_name: "Bob from Google" },
      { name: "", full_name: "Not used" },
      { name: null, full_name: "Used" },
      {},
      { intent: "seller" },
      { intent: "" },
      { intent: 5 },
    ];
    for (const meta of metas) {
      const supabase = authUserFromSupabase({
        id: uid(1),
        email: "a@b.co",
        user_metadata: meta,
      } as unknown as Parameters<typeof authUserFromSupabase>[0]);
      expect(nameFromMetadata(meta)).toBe(supabase.name ?? "");
      expect(intentFromMetadata(meta)).toBe(supabase.intent ?? null);
    }
  });

  it("recognises bcrypt hashes exactly like lib/auth/password.ts", () => {
    const samples = [
      hash("a"),
      `$2b$12$${"Z".repeat(53)}`,
      `$2y$04$${"./".repeat(26)}9`,
      `$2x$10$${"a".repeat(53)}`,
      hash("a").slice(0, 59),
      "deadbeef:cafebabe",
      "$argon2id$v=19$m=65536,t=3,p=4$c2FsdA$aGFzaA",
      "",
    ];
    for (const s of samples) expect(BCRYPT_HASH.test(s)).toBe(isBcryptHash(s));
  });

  it("makes RFC 4122 v5 uuids", () => {
    expect(uuidV5("6ba7b810-9dad-11d1-80b4-00c04fd430c8", "www.example.com")).toBe(
      "2ed6657d-e927-568b-95e1-2665a8aea6a2",
    );
    expect(uuidV5("76637e8a-a426-40e3-9e45-b54ecb7613c0", "credential:abc")).toBe(
      "3e89c634-56d8-5202-918e-dfb8c21de604",
    );
    expect(() => uuidV5("nope", "x")).toThrow(/namespace/);
  });

  it("gives each identity one stable account row id", () => {
    const a = accountRowId("google", "1234");
    expect(a).toBe(accountRowId("google", "1234"));
    expect(a).not.toBe(accountRowId("credential", "1234"));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("timestamps", () => {
  it("parses timestamptz text with any offset, to the microsecond", () => {
    expect(parsePgTimestamptz("1970-01-01 00:00:01.5+00")).toEqual({ seconds: 1, micros: 500000 });
    expect(parsePgTimestamptz("1970-01-01 05:30:00+05:30")).toEqual({ seconds: 0, micros: 0 });
    expect(parsePgTimestamptz("infinity")).toBe("infinity");
    expect(parsePgTimestamptz("yesterday")).toBeNull();
  });

  it("compares instants, not spellings", () => {
    expect(sameInstant("2025-04-01 10:00:00.999999+05:30", "2025-04-01 04:30:00.999999+00")).toBe(
      true,
    );
    expect(sameInstant("2025-04-01 04:30:00.999999+00", "2025-04-01 04:30:00.999998+00")).toBe(
      false,
    );
    expect(sameInstant(null, null)).toBe(true);
    expect(sameInstant("2025-01-01 00:00:00+00", null)).toBe(false);
  });

  it("orders ban ends against the snapshot", () => {
    expect(isAfter("2126-01-01 00:00:00+00", SNAP)).toBe(true);
    expect(isAfter("infinity", SNAP)).toBe(true);
    expect(isAfter("2025-01-01 00:00:00+00", SNAP)).toBe(false);
    expect(isAfter("garbled", SNAP)).toBe(true);
  });
});

describe("buildImportPlan", () => {
  it("maps a password user to auth_users + a credential account", () => {
    const p = plan([
      user(1, {
        email: "  Asha.Rao@Example.COM ",
        rawUserMetaData: JSON.stringify({ name: "Asha Rao", intent: "seller" }),
        createdAt: "2025-01-02 03:04:05.123456+00",
        updatedAt: "2025-02-02 03:04:05.000001+00",
      }),
    ]);
    expect(p.users).toEqual([
      {
        id: uid(1),
        name: "Asha Rao",
        email: "asha.rao@example.com",
        email_verified: true,
        intent: "seller",
        created_at: "2025-01-02 03:04:05.123456+00",
        updated_at: "2025-02-02 03:04:05.000001+00",
      },
    ]);
    expect(p.accounts).toEqual([
      {
        id: accountRowId("credential", uid(1)),
        account_id: uid(1),
        provider_id: "credential",
        user_id: uid(1),
        password: hash("b"),
        created_at: "2025-01-02 03:04:05.123456+00",
        updated_at: "2025-02-02 03:04:05.000001+00",
      },
    ]);
    expect(p.sellerIntent).toBe(1);
  });

  it("maps Google identities by their sub and leaves email identities out", () => {
    const p = plan(
      [user(2, { encryptedPassword: "" }), user(3)],
      [
        identity(1, 2, "google", "109876543210987654321"),
        identity(2, 3, "email", uid(3)),
        identity(3, 3, "google", "100000000000000000003", { createdAt: null, updatedAt: null }),
      ],
    );
    const google = p.accounts.filter((a) => a.provider_id === "google");
    expect(google).toEqual([
      {
        id: accountRowId("google", "100000000000000000003"),
        account_id: "100000000000000000003",
        provider_id: "google",
        user_id: uid(3),
        password: null,
        // No identity timestamps: the user's.
        created_at: "2025-01-01 00:00:00.000001+00",
        updated_at: "2025-01-01 00:00:00.000001+00",
      },
      {
        id: accountRowId("google", "109876543210987654321"),
        account_id: "109876543210987654321",
        provider_id: "google",
        user_id: uid(2),
        password: null,
        created_at: "2025-03-01 00:00:00.25+00",
        updated_at: "2025-03-02 00:00:00+00",
      },
    ]);
    // An empty encrypted_password is no password.
    expect(p.accounts.filter((a) => a.provider_id === "credential").map((a) => a.user_id)).toEqual([
      uid(3),
    ]);
    expect(p.identities).toMatchObject({ google: 2, email: 1, orphan: 0 });
  });

  it("skips deleted, SSO, anonymous and email-less users, and reports them", () => {
    const p = plan(
      [
        user(1),
        user(2, { deletedAt: "2025-06-01 00:00:00+00" }),
        user(3, { isSsoUser: true }),
        user(4, { isAnonymous: true, email: null }),
        user(5, { email: "   " }),
      ],
      [
        identity(1, 2, "google", "222"),
        identity(2, 99, "google", "999"),
        identity(3, 1, "github", "g"),
      ],
    );
    expect(p.users.map((u) => u.id)).toEqual([uid(1)]);
    expect(p.skipped).toEqual([
      { id: uid(2), reason: "deleted" },
      { id: uid(3), reason: "sso" },
      { id: uid(4), reason: "anonymous" },
      { id: uid(5), reason: "no-email" },
    ]);
    expect(p.identities).toMatchObject({ ofSkippedUsers: 1, orphan: 1, other: { github: 1 } });
    expect(p.accounts.every((a) => a.user_id === uid(1))).toBe(true);
  });

  it("reports bans without carrying them", () => {
    const p = plan([
      user(1, { bannedUntil: "2126-01-01 00:00:00+00" }),
      user(2, { bannedUntil: "infinity" }),
      user(3, { bannedUntil: "2025-01-02 00:00:00+00" }),
    ]);
    expect(p.users).toHaveLength(3);
    expect(p.bannedActive).toEqual([uid(1), uid(2)]);
    expect(p.bannedExpired).toBe(1);
  });

  it("keeps unconfirmed users unverified and non-bcrypt hashes verbatim", () => {
    const argon = "$argon2id$v=19$m=65536,t=3,p=4$c2FsdA$aGFzaA";
    const p = plan([user(1, { emailConfirmedAt: null }), user(2, { encryptedPassword: argon })]);
    expect(p.users[0].email_verified).toBe(false);
    expect(p.unverified).toBe(1);
    expect(p.credential).toEqual({ bcrypt: 1, other: 1 });
    expect(p.accounts.find((a) => a.user_id === uid(2))?.password).toBe(argon);
  });

  it("fills missing timestamps from the other one, then the snapshot", () => {
    const p = plan([
      user(1, { createdAt: null, updatedAt: "2025-07-07 07:07:07.070707+00" }),
      user(2, { createdAt: null, updatedAt: null }),
    ]);
    expect(p.users[0]).toMatchObject({
      created_at: "2025-07-07 07:07:07.070707+00",
      updated_at: "2025-07-07 07:07:07.070707+00",
    });
    expect(p.users[1]).toMatchObject({ created_at: SNAP, updated_at: SNAP });
    expect(p.timestampFallbacks).toBe(2);
  });

  it("counts unreadable metadata and users with no sign-in method but a magic link", () => {
    const p = plan([user(1, { rawUserMetaData: "{not json", encryptedPassword: null })]);
    expect(p.unreadableMetadata).toBe(1);
    expect(p.users[0].name).toBe("");
    expect(p.magicLinkOnly).toBe(1);
  });

  it("flags two users whose emails collide once lowercased, and duplicate Google subs", () => {
    const p = plan(
      [user(1, { email: "Same@Example.com" }), user(2, { email: "same@example.com " })],
      [identity(1, 1, "google", "777"), identity(2, 2, "google", "777")],
    );
    expect(p.duplicateEmails).toEqual([{ email: "s***@e***.com", ids: [uid(1), uid(2)] }]);
    expect(p.duplicateAccounts).toHaveLength(1);
  });

  it("counts Google identities whose identity_data.sub disagrees with provider_id", () => {
    const p = plan(
      [user(1)],
      [identity(1, 1, "google", "111", { identityData: JSON.stringify({ sub: "222" }) })],
    );
    expect(p.identities.subMismatch).toBe(1);
  });

  it("gives the same plan whatever order the rows arrive in", () => {
    const users = [user(3), user(1), user(2, { encryptedPassword: null })];
    const ids = [identity(2, 2, "google", "b"), identity(1, 1, "google", "a")];
    const a = plan(users, ids);
    const b = plan([...users].reverse(), [...ids].reverse());
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("refuses a snapshot time that is not a timestamp", () => {
    expect(() => buildImportPlan([], [], { snapshotAt: "now" })).toThrow(/not a timestamp/);
  });
});

describe("reading a backup folder", () => {
  function usersCopy(rows: Record<string, CopyField>[]): Uint8Array {
    return Buffer.from(
      encodeCopyText(rows.map((r) => SUPABASE_USERS_COPY_COLUMNS.map((c) => r[c] ?? null))),
    );
  }
  function identitiesCopy(rows: Record<string, CopyField>[]): Uint8Array {
    return Buffer.from(
      encodeCopyText(rows.map((r) => SUPABASE_IDENTITIES_COPY_COLUMNS.map((c) => r[c] ?? null))),
    );
  }
  const manifest = (users: number, identities: number, extra: object = {}) =>
    JSON.stringify({
      takenAt: SNAP,
      tables: [
        { schema: "auth", table: "identities", rows: identities },
        { schema: "auth", table: "users", rows: users },
      ],
      errors: [],
      ...extra,
    });
  const usersFile = usersCopy([
    {
      id: uid(1),
      email: "A@B.co",
      encrypted_password: hash("q"),
      email_confirmed_at: "2025-01-01 00:00:00+00",
      raw_user_meta_data: JSON.stringify({ name: "Tab\there \\ back" }),
      created_at: "2025-01-01 00:00:00.5+00",
      updated_at: "2025-01-01 00:00:00.5+00",
      is_sso_user: "f",
      is_anonymous: "f",
    },
  ]);
  const identitiesFile = identitiesCopy([
    {
      id: uid(1001),
      user_id: uid(1),
      provider: "google",
      provider_id: "123",
      identity_data: JSON.stringify({ sub: "123" }),
      created_at: "2025-01-01 00:00:00+00",
    },
  ]);

  it("reads the two COPY files and the manifest", () => {
    const s = sourceFromBackup(
      { manifestText: manifest(1, 1), usersCopy: usersFile, identitiesCopy: identitiesFile },
      "E:/backup",
    );
    expect(s.snapshotAt).toBe(SNAP);
    expect(s.manifest).toEqual({ users: 1, identities: 1 });
    const p = buildImportPlan(s.users, s.identities, { snapshotAt: s.snapshotAt });
    expect(p.users[0]).toMatchObject({ email: "a@b.co", name: "Tab\there \\ back" });
    expect(p.accounts.map((a) => a.provider_id)).toEqual(["credential", "google"]);
    expect(status(sourceChecks(p, s), "backup manifest")).toBe("GO");
  });

  it("reports a row count that differs from the manifest", () => {
    const s = sourceFromBackup(
      { manifestText: manifest(2, 1), usersCopy: usersFile, identitiesCopy: identitiesFile },
      "E:/backup",
    );
    const p = buildImportPlan(s.users, s.identities, { snapshotAt: s.snapshotAt });
    expect(status(sourceChecks(p, s), "backup manifest")).toBe("NO-GO");
  });

  it("refuses an unfinished or damaged backup", () => {
    const files = {
      manifestText: manifest(1, 1),
      usersCopy: usersFile,
      identitiesCopy: identitiesFile,
    };
    expect(() => sourceFromBackup({ ...files, manifestText: null }, "E:/b")).toThrow(/unfinished/);
    expect(() => sourceFromBackup({ ...files, manifestText: "{" }, "E:/b")).toThrow(
      /not valid JSON/,
    );
    expect(() =>
      sourceFromBackup(
        {
          ...files,
          manifestText: manifest(1, 1, {
            errors: [{ schema: "auth", table: "users", error: "timeout" }],
          }),
        },
        "E:/b",
      ),
    ).toThrow(/skipped auth\.users: timeout/);
    expect(() => sourceFromBackup({ ...files, usersCopy: null }, "E:/b")).toThrow(
      /users\.copy is missing/,
    );
    expect(() => sourceFromBackup({ ...files, usersCopy: Buffer.from("a\tb\n") }, "E:/b")).toThrow(
      /different column layout/,
    );
  });
});

describe("parseImportArgs", () => {
  it("reads the options", () => {
    expect(
      parseImportArgs([
        "--env",
        ".env.aws",
        "--dry-run",
        "--from-backup",
        "E:\\haat-backups\\2026-11-03",
      ]),
    ).toEqual({
      help: false,
      envPath: ".env.aws",
      dryRun: true,
      backupDir: "E:\\haat-backups\\2026-11-03",
      verbose: false,
    });
    expect(parseImportArgs(["--help"])).toEqual({ help: true });
  });

  it("refuses .env.local however it is spelled", () => {
    for (const p of [".env.local", "E:\\Haat\\.env.local", "./.ENV.LOCAL"]) {
      expect(() => parseImportArgs(["--env", p])).toThrow(/Refusing to run with \.env\.local/);
    }
  });

  it("never reads a valued --dry-run as a write", () => {
    expect(() => parseImportArgs(["--env", ".env.aws", "--dry-run=no"])).toThrow(/takes no value/);
  });

  it("refuses unknown options, stray words and a missing --env", () => {
    expect(() => parseImportArgs(["--env", ".env.aws", "--dryrun=1"])).toThrow(
      /Unknown option --dryrun/,
    );
    expect(() => parseImportArgs(["import", "--env", ".env.aws"])).toThrow(/Unexpected argument/);
    expect(() => parseImportArgs(["--dry-run"])).toThrow(/--env <file> is required/);
    expect(() => parseImportArgs(["--env", ".env.aws", "--from-backup="])).toThrow(
      /needs a folder/,
    );
  });
});

describe("resolveImportConfig", () => {
  const SUPABASE = "postgresql://postgres:pw@db.ojerbgsrdqaoqjvhwecn.supabase.co:5432/postgres";
  const RDS = "postgresql://haat_app:hex@haat-db.abc.eu-west-2.rds.amazonaws.com:5432/haat";

  it("pairs the Supabase source with the RDS target", () => {
    expect(
      resolveImportConfig(
        { SOURCE_DATABASE_URL: SUPABASE, TARGET_DATABASE_URL: RDS },
        { dryRun: false, backupDir: null },
      ),
    ).toEqual({ source: { kind: "db", url: SUPABASE }, target: RDS });
  });

  it("lets a dry run go without a target, never a real run", () => {
    expect(
      resolveImportConfig({ SOURCE_DATABASE_URL: SUPABASE }, { dryRun: true, backupDir: null })
        .target,
    ).toBeNull();
    expect(() =>
      resolveImportConfig({ SOURCE_DATABASE_URL: SUPABASE }, { dryRun: false, backupDir: null }),
    ).toThrow(/needs TARGET_DATABASE_URL/);
  });

  it("needs no source URL with --from-backup", () => {
    expect(
      resolveImportConfig({ TARGET_DATABASE_URL: RDS }, { dryRun: false, backupDir: "E:/b" })
        .source,
    ).toEqual({ kind: "backup", dir: "E:/b" });
    expect(() =>
      resolveImportConfig({ TARGET_DATABASE_URL: RDS }, { dryRun: false, backupDir: null }),
    ).toThrow(/needs SOURCE_DATABASE_URL/);
  });

  it("refuses a Supabase target", () => {
    expect(() =>
      resolveImportConfig(
        { SOURCE_DATABASE_URL: RDS, TARGET_DATABASE_URL: SUPABASE },
        { dryRun: true, backupDir: null },
      ),
    ).toThrow(/Supabase host/);
  });

  it("refuses source and target on the same host, even on different ports and from a backup", () => {
    const sameHost = RDS.replace(":5432/", ":6543/");
    for (const backupDir of [null, "E:/b"]) {
      expect(() =>
        resolveImportConfig(
          { SOURCE_DATABASE_URL: sameHost, TARGET_DATABASE_URL: RDS },
          { dryRun: false, backupDir },
        ),
      ).toThrow(/same host/);
    }
  });
});

describe("emailConflicts", () => {
  it("names target accounts that hold an imported email under another id", () => {
    const p = plan([user(1), user(2)]);
    expect(
      emailConflicts(p.users, [
        { id: uid(1), email: "user1@example.com" },
        { id: uid(77), email: "USER2@example.com" },
      ]),
    ).toEqual([{ email: "u***@e***.com", importId: uid(2), targetId: uid(77) }]);
  });
});

describe("verification", () => {
  const p = plan(
    [user(1), user(2, { encryptedPassword: null }), user(3, { deletedAt: SNAP })],
    [identity(1, 2, "google", "1098")],
  );
  const profiles = [uid(1), uid(2), uid(500)];

  it("is GO when the target holds exactly the plan", () => {
    const results = verifyTarget(p, targetFor(p, profiles));
    expect(results.every((r) => r.status === "GO")).toBe(true);
  });

  it("compares timestamps as instants and accounts by identity, not row id", () => {
    const t = targetFor(p, profiles);
    t.users[0].created_at = "2025-01-01 05:30:00.000001+05:30";
    t.accounts[0].id = "11111111-2222-4333-8444-555555555555";
    expect(compareUsers(p.users, t.users).matched).toBe(2);
    expect(compareAccounts(p.accounts, t.accounts).matched).toBe(2);
  });

  it("names the differing fields, never their values", () => {
    const t = targetFor(p, profiles);
    const credential = t.accounts.find((a) => a.provider_id === "credential");
    if (credential) credential.password = hash("z");
    const results = verifyTarget(p, t);
    const row = results.find((r) => r.check === "auth_accounts rows");
    expect(row?.status).toBe("NO-GO");
    expect(row?.detail).toContain("(password)");
    expect(row?.detail).not.toContain("$2a$");
  });

  it("is NO-GO for a missing row, an extra user or another provider", () => {
    const missing = targetFor(p, profiles);
    missing.accounts = missing.accounts.filter((a) => a.provider_id !== "google");
    missing.byProvider.google = 0;
    expect(status(verifyTarget(p, missing), "auth_accounts rows")).toBe("NO-GO");
    expect(status(verifyTarget(p, missing), "google count")).toBe("NO-GO");

    const extra = targetFor(p, profiles);
    extra.userCount += 1;
    const users = verifyTarget(p, extra).find((r) => r.check === "users count");
    expect(users?.status).toBe("NO-GO");
    expect(users?.detail).toContain("--reset-target-only");

    const other = targetFor(p, profiles);
    other.byProvider.github = 1;
    expect(status(verifyTarget(p, other), "other providers")).toBe("NO-GO");
  });

  it("checks that every profile of an imported user has an account", () => {
    const t = targetFor(p, profiles);
    t.users = t.users.filter((u) => u.id !== uid(1));
    expect(status(verifyTarget(p, t), "profiles")).toBe("NO-GO");
    // A skipped (deleted) user's profile is reported, not failed.
    expect(status(verifyTarget(p, targetFor(p, [...profiles, uid(3)])), "profiles")).toBe("WARN");
    expect(status(verifyTarget(p, targetFor(p, null)), "profiles")).toBe("NO-GO");
  });

  it("warns when an account can never get a profile because its email is taken", () => {
    // uid(2) has no profile yet; a legacy profile (uid(500)) holds its email.
    const t = targetFor(p, [uid(1), uid(500)]);
    t.profileEmailOwner = new Map([
      ["user1@example.com", uid(1)],
      ["user2@example.com", uid(500)],
    ]);
    const row = verifyTarget(p, t).find((r) => r.check === "profiles");
    expect(row?.status).toBe("WARN");
    expect(row?.detail).toContain("0 account(s) get a profile at first sign-in");
    expect(row?.detail).toContain(`1 account(s) can never get a profile`);
    expect(row?.detail).toContain(uid(2));

    // The same email under the user's own id, or no holder at all, is fine.
    const free = targetFor(p, [uid(1), uid(500)]);
    free.profileEmailOwner = new Map([["user1@example.com", uid(1)]]);
    const ok = verifyTarget(p, free).find((r) => r.check === "profiles");
    expect(ok?.status).toBe("GO");
    expect(ok?.detail).toContain("1 account(s) get a profile at first sign-in");
  });

  it("prints the three sides of the counts", () => {
    const table = countsTable(p, null, targetFor(p));
    expect(table).toContain("users       -       2        2");
    expect(table).toContain("google      -       1        1");
  });
});

describe("sourceChecks", () => {
  const source = (over: Partial<SourceData> = {}): SourceData => ({
    label: "test",
    snapshotAt: SNAP,
    users: [],
    identities: [],
    recount: null,
    manifest: null,
    ...over,
  });

  it("compares the source's own SQL counts with the rows read", () => {
    const p = plan([user(1), user(2, { deletedAt: SNAP })], [identity(1, 1, "google", "x")]);
    const recount = {
      usersTotal: 2,
      usersImportable: 1,
      credential: 1,
      google: 1,
      identitiesTotal: 1,
    };
    expect(status(sourceChecks(p, source({ recount })), "source recount")).toBe("GO");
    expect(
      status(sourceChecks(p, source({ recount: { ...recount, credential: 2 } })), "source recount"),
    ).toBe("NO-GO");
  });

  it("blocks duplicate emails and warns about what is not carried", () => {
    const p = plan([
      user(1, { email: "x@y.co" }),
      user(2, { email: "X@y.co" }),
      user(3, { bannedUntil: "infinity" }),
      user(4, { encryptedPassword: "plain" }),
      user(5, { isSsoUser: true }),
    ]);
    const results = sourceChecks(p, source());
    expect(status(results, "unique emails")).toBe("NO-GO");
    expect(status(results, "bans")).toBe("WARN");
    expect(status(results, "password hashes")).toBe("WARN");
    expect(status(results, "skipped users")).toBe("WARN");
  });
});

describe("redacted output", () => {
  it("masks emails", () => {
    expect(redactEmail("asha.rao@example.com")).toBe("a***@e***.com");
    expect(redactEmail("nope")).toBe("***");
  });

  it("samples three users, preferring password+Google, password-only, Google-only, with no secrets", () => {
    const p = plan(
      [user(1), user(2, { encryptedPassword: null }), user(3), user(4)],
      [
        identity(1, 2, "google", "109876543210987654321"),
        identity(2, 3, "google", "100000000000000000003"),
      ],
    );
    const lines = sampleLines(p);
    expect(lines).toHaveLength(9);
    const text = lines.join("\n");
    expect(text).toMatch(/1\. id 00000000\.\.\..*\n.*\n.*credential \(bcrypt \$2a cost 10.*google/);
    expect(text).toContain("accounts: google (sub 10*** (21 chars))");
    for (const u of p.users) expect(text).not.toContain(u.email);
    for (const a of p.accounts) {
      if (a.password) expect(text).not.toContain(a.password);
      if (a.provider_id === "google") expect(text).not.toContain(a.account_id);
    }
  });
});

describe("SQL", () => {
  const recordColumns = (sql: string) =>
    /AS r\(([^)]*)\)/
      .exec(sql)?.[1]
      .split(", ")
      .map((c) => c.split(" ")[0]);

  it("sends each table's rows as one text parameter, expanded by jsonb_to_recordset", () => {
    for (const sql of [UPSERT_USERS_SQL, UPSERT_ACCOUNTS_SQL]) {
      expect(sql).toContain("jsonb_to_recordset($1::text::jsonb)");
      expect(sql).not.toContain("$2");
      expect(sql).toContain("IS DISTINCT FROM");
      expect(sql).toContain("RETURNING (t.xmax = 0) AS inserted");
    }
    expect(UPSERT_USERS_SQL).toContain(
      "AS r(id uuid, name text, email text, email_verified boolean, intent text, created_at timestamptz, updated_at timestamptz)",
    );
  });

  it("upserts users by id and accounts by identity", () => {
    expect(UPSERT_USERS_SQL).toContain("INSERT INTO public.auth_users AS t");
    expect(UPSERT_USERS_SQL).toContain("ON CONFLICT (id) DO UPDATE SET name = excluded.name,");
    expect(UPSERT_ACCOUNTS_SQL).toContain("INSERT INTO public.auth_accounts AS t");
    expect(UPSERT_ACCOUNTS_SQL).toContain(
      "ON CONFLICT (provider_id, account_id) DO UPDATE SET user_id = excluded.user_id, password = excluded.password,",
    );
    expect(UPSERT_ACCOUNTS_SQL).not.toMatch(/SET .*\bid = excluded\.id/);
  });

  it("has a payload whose keys are exactly the recordset columns (a typo would load NULLs)", () => {
    const p = plan([user(1)], [identity(1, 1, "google", "9")]);
    expect(recordColumns(UPSERT_USERS_SQL)).toEqual(USER_COLUMNS.map(([n]) => n));
    expect(recordColumns(UPSERT_ACCOUNTS_SQL)).toEqual(ACCOUNT_COLUMNS.map(([n]) => n));
    for (const u of p.users)
      expect(Object.keys(u).sort()).toEqual(USER_COLUMNS.map(([n]) => n).sort());
    for (const a of p.accounts) {
      expect(Object.keys(a).sort()).toEqual(ACCOUNT_COLUMNS.map(([n]) => n).sort());
    }
  });

  it("refuses a target where anyone has signed in (the app is live there)", () => {
    expect(liveTargetReason(0)).toBeNull();
    expect(liveTargetReason(3)).toContain("auth_sessions holds 3 session(s)");
    expect(TARGET_TABLES_SQL).toContain(
      "to_regclass('public.auth_sessions') IS NOT NULL AS auth_sessions",
    );
    expect(TARGET_SESSION_COUNT_SQL).toBe("SELECT count(*)::int AS n FROM public.auth_sessions");
  });

  it("reads each profile's email for the collision check", () => {
    expect(TARGET_PROFILES_SQL).toBe("SELECT id::text AS id, email FROM public.users");
  });

  it("reads the target back under the same names", () => {
    for (const [name] of USER_COLUMNS)
      expect(TARGET_USERS_SQL).toMatch(new RegExp(`\\b${name}\\b`));
    for (const [name] of ACCOUNT_COLUMNS)
      expect(TARGET_ACCOUNTS_SQL).toMatch(new RegExp(`\\b${name}\\b`));
    expect(TARGET_USERS_SQL).toContain("created_at::text AS created_at");
  });
});
