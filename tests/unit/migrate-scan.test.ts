// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  scanEnumValueUse,
  scanMigrationSql,
  stripLineComment,
} from "@/scripts/aws/lib/migration-scan";

const scan = (sql: string) => scanMigrationSql("drizzle/9999_x.sql", sql);

describe("scanMigrationSql", () => {
  it("fails references to Supabase's auth and storage schemas, with file:line", () => {
    const f = scan(
      [
        'CREATE TABLE "x" ("id" uuid);',
        'ALTER TABLE "x" ADD CONSTRAINT "fk" FOREIGN KEY ("id") REFERENCES "auth"."users"("id");',
        "SELECT * FROM storage.objects;",
      ].join("\n"),
    );
    expect(f.map((x) => [x.line, x.rule, x.status])).toEqual([
      [2, "auth-schema", "fails"],
      [3, "storage-schema", "fails"],
    ]);
    expect(f[0].file).toBe("drizzle/9999_x.sql");
  });

  it("reports auth.uid() policies once, as failing", () => {
    const f = scan(
      'CREATE POLICY "own" ON "users" FOR SELECT TO authenticated USING ((select auth.uid()) = id);',
    );
    const rules = f.map((x) => x.rule);
    expect(rules).toContain("auth-function");
    expect(rules).not.toContain("auth-schema");
    expect(f.find((x) => x.rule === "policy")?.status).toBe("fails");
  });

  it("accepts the placeholder roles and names every role on the line", () => {
    const [f] = scan('REVOKE ALL ON TABLE "ad_campaigns" FROM anon, authenticated;');
    expect(f.status).toBe("ok");
    expect(f.handling).toContain("anon, authenticated");
  });

  it("fails Supabase-only roles and features", () => {
    expect(scan("GRANT ALL ON TABLE x TO supabase_admin;")[0].status).toBe("fails");
    expect(scan("SELECT cron.schedule('a', '* * * * *', 'select 1');")[0].status).toBe("fails");
    expect(scan("SELECT vault.create_secret('x');")[0].status).toBe("fails");
  });

  it("knows which extensions prepare-target creates", () => {
    expect(scan("CREATE EXTENSION IF NOT EXISTS vector;")[0].status).toBe("ok");
    expect(scan('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";')[0].status).toBe("ok");
    expect(scan("CREATE EXTENSION pg_cron;")[0].status).toBe("fails");
    expect(scan("SELECT extensions.uuid_generate_v4();")[0].status).toBe("ok");
  });

  it("ignores comments, our own auth_* tables and look-alike words", () => {
    expect(
      scan(
        [
          "-- references auth.users and storage.objects in prose",
          "/* storage.objects",
          "   auth.users */",
          'CREATE TABLE "auth_users" ("id" uuid, "anonymous" boolean);',
          'ALTER TABLE "auth_accounts" ADD CONSTRAINT "f" FOREIGN KEY ("user_id") REFERENCES "public"."auth_users"("id");',
          "SELECT 1; --> statement-breakpoint",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("keeps -- inside string literals as code", () => {
    expect(stripLineComment("SELECT '--not a comment' AS x -- real comment")).toBe(
      "SELECT '--not a comment' AS x ",
    );
  });
});

describe("scanEnumValueUse", () => {
  it("fails a later use of a label added in the same migrate run", () => {
    const f = scanEnumValueUse([
      { file: "a.sql", text: `ALTER TYPE "kind" ADD VALUE 'payout_sent';` },
      { file: "b.sql", text: `UPDATE n SET kind = 'payout_sent' WHERE false;` },
    ]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ file: "b.sql", line: 1, status: "fails", rule: "enum-value-use" });
  });

  it("is quiet when nothing uses the new label", () => {
    expect(
      scanEnumValueUse([{ file: "a.sql", text: `ALTER TYPE "kind" ADD VALUE 'x' BEFORE 'y';` }]),
    ).toEqual([]);
  });
});

describe("the repository's migrations", () => {
  it("contain nothing that fails on RDS", () => {
    const folder = join(process.cwd(), "drizzle");
    const journal = JSON.parse(readFileSync(join(folder, "meta", "_journal.json"), "utf8")) as {
      entries: Array<{ tag: string }>;
    };
    const files = journal.entries.map((e) => ({
      file: `drizzle/${e.tag}.sql`,
      text: readFileSync(join(folder, `${e.tag}.sql`), "utf8"),
    }));
    const findings = [
      ...files.flatMap(({ file, text }) => scanMigrationSql(file, text)),
      ...scanEnumValueUse(files),
    ];
    expect(findings.filter((f) => f.status === "fails")).toEqual([]);
  });
});
