/**
 * haat — Supabase → AWS migration tooling (ADR-014).
 * Operator sequence: docs/runbooks/aws-cutover.md.
 *
 *   npx tsx scripts/aws/migrate.ts <command> --env .env.aws [options]
 *
 * Config comes ONLY from the --env file (scripts/aws/env.example documents
 * every key); nothing is read from .env.local except by verify-db
 * --self-test. The source (Supabase) is only ever opened read-only, and every
 * command that writes refuses to run when the target is a Supabase host or
 * the same server as the source.
 *
 * No pg_dump / psql needed: everything is postgres.js, @aws-sdk/client-s3
 * and fetch.
 */

import { basename, resolve } from "node:path";
import { copyDbCommand } from "./commands/copy-db";
import { preflightCommand } from "./commands/preflight";
import { prepareTargetCommand } from "./commands/prepare-target";
import { rewriteUrlsCommand } from "./commands/rewrite-urls";
import { scanMigrationsCommand, schemaCommand } from "./commands/schema";
import { copyStorageCommand, verifyStorageCommand } from "./commands/storage";
import { verifyDbCommand } from "./commands/verify-db";
import { writeCheckCommand } from "./commands/write-check";
import { parseArgs, stringFlag } from "./lib/args";
import { loadEnvFile } from "./lib/config";
import type { Command, Ctx } from "./lib/context";
import { errorMessage } from "./lib/pg";

const COMMANDS: Record<string, { run: Command; needsEnv: boolean; summary: string }> = {
  preflight: {
    run: preflightCommand,
    needsEnv: true,
    summary: "GO/NO-GO table: databases, S3, media domain",
  },
  "scan-migrations": {
    run: scanMigrationsCommand,
    needsEnv: false,
    summary: "list Supabase-only statements in drizzle/*.sql (no database)",
  },
  "prepare-target": {
    run: prepareTargetCommand,
    needsEnv: true,
    summary: "RDS: app role, extensions, placeholder roles, ownership (master user)",
  },
  schema: {
    run: schemaCommand,
    needsEnv: true,
    summary: "apply drizzle migrations to RDS, compare journals",
  },
  "write-check": {
    run: writeCheckCommand,
    needsEnv: true,
    summary: "--save f / --compare f: prove Supabase stopped taking writes",
  },
  "copy-db": {
    run: copyDbCommand,
    needsEnv: true,
    summary:
      "TRUNCATE + COPY every public table, verify md5, set sequences [--yes] [--reset-target-only] [--manifest f]",
  },
  "verify-db": {
    run: verifyDbCommand,
    needsEnv: true,
    summary:
      "row counts + md5 + schema [--tables] [--exclude-columns rewritten] [--source-manifest f] [--self-test]",
  },
  "copy-storage": {
    run: copyStorageCommand,
    needsEnv: true,
    summary: "Supabase Storage -> S3, idempotent [--from-backup dir] [--dry-run] [--buckets]",
  },
  "verify-storage": {
    run: verifyStorageCommand,
    needsEnv: true,
    summary: "per-bucket counts/bytes, every object present with equal size",
  },
  "rewrite-urls": {
    run: rewriteUrlsCommand,
    needsEnv: true,
    summary: "swap stored Supabase URLs for MEDIA_PUBLIC_BASE_URL, scan for leftovers [--dry-run]",
  },
};

function help(): string {
  const width = Math.max(...Object.keys(COMMANDS).map((c) => c.length));
  return [
    "usage: npx tsx scripts/aws/migrate.ts <command> --env <file> [options]",
    "",
    ...Object.entries(COMMANDS).map(([name, c]) => `  ${name.padEnd(width)}  ${c.summary}`),
    "",
    "common options: --verbose",
    "runbook: docs/runbooks/aws-cutover.md",
  ].join("\n");
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (!args.command || args.flags.help === true) {
    console.info(help());
    return args.command ? 0 : 2;
  }
  const entry = COMMANDS[args.command];
  if (!entry) {
    console.error(`Unknown command "${args.command}".\n\n${help()}`);
    return 2;
  }
  const repoRoot = resolve(__dirname, "..", "..");
  let env = {};
  if (entry.needsEnv) {
    const envPath = stringFlag(args.flags.env);
    if (!envPath)
      throw new Error("--env <file> is required (copy scripts/aws/env.example to .env.aws).");
    // .env.local is production's app config. Only the read-only self-test may use it.
    const selfTest = args.command === "verify-db" && args.flags["self-test"] === true;
    if (basename(envPath) === ".env.local" && !selfTest) {
      throw new Error(
        "Refusing to run with .env.local (production). Use a separate .env.aws file.",
      );
    }
    env = loadEnvFile(envPath);
  }
  const ctx: Ctx = { env, flags: args.flags, verbose: args.flags.verbose === true, repoRoot };
  return entry.run(ctx);
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(`\nFAILED: ${errorMessage(e)}`);
    process.exit(1);
  },
);
