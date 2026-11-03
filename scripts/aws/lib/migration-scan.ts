/**
 * Scan the Drizzle migrations for statements that only work on Supabase.
 * Pure: takes file text, returns findings (tests/unit/migrate-scan.test.ts).
 *
 * Every finding says how the RDS target handles it:
 *   ok     → works on RDS as prepared by prepare-target (placeholder roles,
 *            the extensions schema, pre-created extensions);
 *   fails  → would fail on plain Postgres; the schema command stops before
 *            applying anything;
 *   review → probably fine, but a person should read it.
 *
 * Comments are ignored (`-- …` to end of line), so prose that mentions
 * auth.users or storage does not count.
 */

export type ScanStatus = "ok" | "fails" | "review";

export type ScanFinding = {
  file: string;
  line: number;
  rule: string;
  status: ScanStatus;
  text: string;
  handling: string;
};

/** Extensions prepare-target creates before the migrations run. */
export const PREPARED_EXTENSIONS = ["vector", "pgcrypto", "uuid-ossp"] as const;
/** Roles prepare-target creates as NOLOGIN placeholders. */
export const PLACEHOLDER_ROLES = ["anon", "authenticated", "service_role"] as const;

type Rule = {
  id: string;
  pattern: RegExp;
  classify: (match: RegExpMatchArray, code: string) => { status: ScanStatus; handling: string };
};

const RULES: Rule[] = [
  {
    id: "auth-function",
    pattern: /\bauth\s*\.\s*(uid|jwt|role|email)\s*\(/i,
    classify: () => ({
      status: "fails",
      handling: "auth.uid()/auth.jwt() exist only on Supabase. Remove the policy or rewrite it.",
    }),
  },
  {
    id: "auth-schema",
    pattern: /(?:"auth"|\bauth)\s*\.\s*(?!(?:uid|jwt|role|email)\s*\()"?[a-z_]/i,
    classify: () => ({
      status: "fails",
      handling: "The auth schema does not exist on RDS. Must be removed before cutover.",
    }),
  },
  {
    id: "storage-schema",
    pattern: /(?:"storage"|\bstorage)\s*\.\s*"?[a-z_]/i,
    classify: () => ({
      status: "fails",
      handling: "The storage schema does not exist on RDS. Must be removed before cutover.",
    }),
  },
  {
    id: "extensions-schema",
    pattern: /(?:"extensions"|\bextensions)\s*\.\s*"?[a-z_]/i,
    classify: () => ({
      status: "ok",
      handling:
        'prepare-target creates schema "extensions" with pgcrypto and uuid-ossp in it, as on Supabase.',
    }),
  },
  {
    id: "supabase-role",
    pattern: /\b(supabase_[a-z_]+|pgsodium_[a-z_]+|dashboard_user|authenticator)\b/i,
    classify: (m) => ({
      status: "fails",
      handling: `Role ${m[1]} exists only on Supabase. Remove the statement.`,
    }),
  },
  {
    id: "default-privileges",
    pattern: /\bALTER\s+DEFAULT\s+PRIVILEGES\b/i,
    classify: (_m, code) =>
      /\b(anon|authenticated|service_role)\b/i.test(code)
        ? {
            status: "ok",
            handling: "Targets placeholder roles only; prepare-target creates them NOLOGIN.",
          }
        : { status: "review", handling: "Check which roles it names exist on RDS." },
  },
  {
    id: "placeholder-role",
    pattern: /\b(anon|authenticated|service_role)\b/i,
    classify: (_m, code) => {
      const roles = [
        ...new Set(
          [...code.matchAll(/\b(anon|authenticated|service_role)\b/gi)].map((r) =>
            r[1].toLowerCase(),
          ),
        ),
      ];
      return {
        status: "ok",
        handling: `prepare-target creates ${roles.join(", ")} as NOLOGIN placeholder role(s), so the statement applies and grants nothing usable.`,
      };
    },
  },
  {
    id: "policy",
    pattern: /\bCREATE\s+POLICY\b/i,
    classify: (_m, code) =>
      /\bauth\s*\./i.test(code)
        ? { status: "fails", handling: "Policy uses the auth schema. Remove or rewrite it." }
        : { status: "review", handling: "Plain policy; the app's owner role bypasses it." },
  },
  {
    id: "extension",
    pattern: /\bCREATE\s+EXTENSION\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([a-z0-9_-]+)"?/i,
    classify: (m) =>
      (PREPARED_EXTENSIONS as readonly string[]).includes(m[1].toLowerCase())
        ? {
            status: "ok",
            handling: `prepare-target creates ${m[1]} first; IF NOT EXISTS makes this a no-op.`,
          }
        : {
            status: "fails",
            handling: `Extension ${m[1]} is not created by prepare-target (and may not exist on RDS).`,
          },
  },
  {
    id: "supabase-feature",
    pattern: /\b(vault|pgsodium|net|cron|graphql|realtime)\s*\.\s*[a-z_]/i,
    classify: (m) => ({
      status: "fails",
      handling: `${m[1]}.* is a Supabase-only feature. Remove it.`,
    }),
  },
  {
    id: "publication",
    pattern: /\bPUBLICATION\b/i,
    classify: () => ({
      status: "review",
      handling: "Publications (Supabase Realtime) are not migrated. Check it is needed.",
    }),
  },
  {
    id: "owner-to",
    pattern: /\bOWNER\s+TO\s+"?([a-z_][a-z0-9_]*)"?/i,
    classify: (m) =>
      m[1].toLowerCase() === "haat_app"
        ? { status: "ok", handling: "haat_app exists on RDS." }
        : { status: "review", handling: `Role ${m[1]} must exist on RDS.` },
  },
  {
    id: "row-level-security",
    pattern: /\bENABLE\s+ROW\s+LEVEL\s+SECURITY\b/i,
    classify: () => ({
      status: "ok",
      handling: "Works on plain Postgres; haat_app owns the tables and bypasses RLS.",
    }),
  },
];

/** The code part of a SQL line: everything before a `--` comment. */
export function stripLineComment(line: string): string {
  // Ignore `--` inside a single-quoted string.
  let inString = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'") inString = !inString;
    else if (!inString && ch === "-" && line[i + 1] === "-") return line.slice(0, i);
  }
  return line;
}

export function scanMigrationSql(file: string, text: string): ScanFinding[] {
  const out: ScanFinding[] = [];
  const lines = text.split(/\r?\n/);
  let inBlockComment = false;
  lines.forEach((raw, index) => {
    let line = raw;
    if (inBlockComment) {
      const end = line.indexOf("*/");
      if (end < 0) return;
      line = line.slice(end + 2);
      inBlockComment = false;
    }
    line = line.replace(/\/\*.*?\*\//g, "");
    const open = line.indexOf("/*");
    if (open >= 0) {
      line = line.slice(0, open);
      inBlockComment = true;
    }
    const code = stripLineComment(line);
    if (!code.trim()) return;
    const seen = new Set<string>();
    for (const rule of RULES) {
      const m = code.match(rule.pattern);
      if (!m) continue;
      // auth.uid() also matches the broader auth-schema rule; report once.
      if (rule.id === "auth-schema" && seen.has("auth-function")) continue;
      seen.add(rule.id);
      const { status, handling } = rule.classify(m, code);
      out.push({ file, line: index + 1, rule: rule.id, status, text: code.trim(), handling });
    }
  });
  return out;
}

/**
 * `ALTER TYPE … ADD VALUE 'x'` runs inside the migrator's single transaction
 * on a fresh database; Postgres refuses to USE a label added in the same
 * transaction. Flag any later migration that names such a label.
 */
export function scanEnumValueUse(
  files: ReadonlyArray<{ file: string; text: string }>,
): ScanFinding[] {
  const out: ScanFinding[] = [];
  const added: Array<{ label: string; fileIndex: number }> = [];
  files.forEach(({ file, text }, fileIndex) => {
    const lines = text.split(/\r?\n/);
    lines.forEach((raw, i) => {
      const code = stripLineComment(raw);
      const add = code.match(/\bADD\s+VALUE\s+(?:IF\s+NOT\s+EXISTS\s+)?'((?:[^']|'')*)'/i);
      if (add) {
        added.push({ label: add[1].replace(/''/g, "'"), fileIndex });
        return;
      }
      for (const a of added) {
        if (a.fileIndex > fileIndex) continue;
        const literal = `'${a.label.replace(/'/g, "''")}'`;
        if (code.includes(literal)) {
          out.push({
            file,
            line: i + 1,
            rule: "enum-value-use",
            status: "fails",
            text: code.trim(),
            handling: `Uses enum label ${literal}, added earlier in the same migrate transaction.`,
          });
        }
      }
    });
  });
  return out;
}
