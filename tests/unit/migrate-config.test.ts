// @vitest-environment node
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listFlag, parseArgs } from "@/scripts/aws/lib/args";
import {
  assertSafeTargets,
  describeDbUrl,
  isSupabaseHost,
  loadEnvFile,
  parseDbUrl,
  requireKeys,
} from "@/scripts/aws/lib/config";

const SUPABASE = "postgresql://postgres:pw@db.ojerbgsrdqaoqjvhwecn.supabase.co:5432/postgres";
const RDS_ADMIN =
  "postgresql://haat_admin:p%40ss@haat-db.abc.eu-west-2.rds.amazonaws.com:5432/haat";
const RDS_APP = "postgresql://haat_app:hex@haat-db.abc.eu-west-2.rds.amazonaws.com:5432/haat";

describe("parseArgs", () => {
  it("reads the command, valued flags and boolean flags", () => {
    expect(
      parseArgs([
        "verify-db",
        "--env",
        ".env.aws",
        "--tables=users,orders",
        "--self-test",
        "extra",
      ]),
    ).toEqual({
      command: "verify-db",
      flags: { env: ".env.aws", tables: "users,orders", "self-test": true },
      rest: ["extra"],
    });
  });

  it("never lets a boolean flag swallow the next word", () => {
    expect(parseArgs(["--dry-run", "copy-storage"]).command).toBe("copy-storage");
  });

  it("refuses a valued flag without a value", () => {
    expect(() => parseArgs(["copy-db", "--env"])).toThrow(/--env needs a value/);
    expect(() => parseArgs(["copy-db", "--env", "--yes"])).toThrow(/--env needs a value/);
  });

  it("splits comma lists", () => {
    expect(listFlag(" a, b ,a,,")).toEqual(["a", "b"]);
    expect(listFlag(undefined)).toEqual([]);
    expect(listFlag(true)).toEqual([]);
  });
});

describe("database URLs", () => {
  it("decodes credentials and never prints the password", () => {
    expect(parseDbUrl(RDS_ADMIN)).toMatchObject({
      user: "haat_admin",
      password: "p@ss",
      database: "haat",
    });
    expect(describeDbUrl(RDS_ADMIN)).toBe(
      "haat_admin@haat-db.abc.eu-west-2.rds.amazonaws.com:5432/haat",
    );
    expect(describeDbUrl(RDS_ADMIN)).not.toContain("p@ss");
  });

  it("rejects non-Postgres URLs", () => {
    expect(() => parseDbUrl("https://example.com")).toThrow(/postgresql/);
  });
});

describe("source/target guards", () => {
  it("recognises every Supabase host shape", () => {
    expect(isSupabaseHost("db.ojerbgsrdqaoqjvhwecn.supabase.co")).toBe(true);
    expect(isSupabaseHost("aws-0-ap-south-1.pooler.supabase.com")).toBe(true);
    expect(isSupabaseHost("auth.haatglobal.com")).toBe(true);
    expect(isSupabaseHost("haat-db.abc.eu-west-2.rds.amazonaws.com")).toBe(false);
  });

  it("refuses a Supabase target", () => {
    expect(() => assertSafeTargets({ source: RDS_APP, targets: [SUPABASE] })).toThrow(
      /Supabase host/,
    );
  });

  it("refuses source and target on the same server", () => {
    const other = RDS_APP.replace(/\/haat$/, "/postgres");
    expect(() => assertSafeTargets({ source: other, targets: [RDS_APP] })).toThrow(/same server/);
  });

  it("refuses admin and app URLs that name different databases", () => {
    expect(() =>
      assertSafeTargets({
        source: SUPABASE,
        targets: [RDS_ADMIN, RDS_APP.replace(/\/haat$/, "/other")],
      }),
    ).toThrow(/same host, port and database/);
  });

  it("accepts Supabase -> RDS, and the read-only self-test", () => {
    expect(() =>
      assertSafeTargets({ source: SUPABASE, targets: [RDS_ADMIN, RDS_APP] }),
    ).not.toThrow();
    expect(() =>
      assertSafeTargets({ source: SUPABASE, targets: [SUPABASE], selfTest: true }),
    ).not.toThrow();
  });
});

describe("env file", () => {
  it("drops blank values and reports missing keys together", () => {
    const dir = mkdtempSync(join(tmpdir(), "haat-migrate-"));
    const file = join(dir, ".env.aws");
    writeFileSync(file, 'SOURCE_DATABASE_URL="postgresql://u:p@h:5432/d"\nS3_REGION=\n# comment\n');
    const env = loadEnvFile(file);
    expect(env).toEqual({ SOURCE_DATABASE_URL: "postgresql://u:p@h:5432/d" });
    expect(() => requireKeys(env, ["S3_REGION", "S3_PUBLIC_BUCKET"], "copy-storage")).toThrow(
      "copy-storage needs S3_REGION, S3_PUBLIC_BUCKET in the env file.",
    );
  });

  it("explains a missing env file", () => {
    expect(() => loadEnvFile(join(tmpdir(), "does-not-exist.env"))).toThrow(/env.example/);
  });
});
