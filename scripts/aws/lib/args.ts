/**
 * Command-line parsing for scripts/aws/migrate.ts. Pure.
 *
 *   migrate.ts <command> --env .env.aws --tables a,b --dry-run
 *
 * `--key value` and `--key=value` both work. Flags listed in BOOLEAN_FLAGS
 * never take a value, so `--dry-run copy-db` cannot swallow a word by
 * accident.
 */

export const BOOLEAN_FLAGS = new Set([
  "self-test",
  "dry-run",
  "yes",
  "force",
  "no-verify",
  "allow-schema-diff",
  "skip-s3-check",
  "reset-target-only",
  "verbose",
  "help",
  "independent",
]);

export type ParsedArgs = {
  command: string | undefined;
  flags: Record<string, string | true>;
  /** Words that were neither the command nor a flag. */
  rest: string[];
};

export function parseArgs(argv: readonly string[]): ParsedArgs {
  const flags: Record<string, string | true> = {};
  const rest: string[] = [];
  let command: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const body = arg.slice(2);
      const eq = body.indexOf("=");
      if (eq >= 0) {
        flags[body.slice(0, eq)] = body.slice(eq + 1);
        continue;
      }
      if (BOOLEAN_FLAGS.has(body)) {
        flags[body] = true;
        continue;
      }
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new Error(`--${body} needs a value`);
      }
      flags[body] = next;
      i++;
      continue;
    }
    if (command === undefined) command = arg;
    else rest.push(arg);
  }
  return { command, flags, rest };
}

/** A comma-separated flag as a trimmed, de-duplicated list ([] when absent). */
export function listFlag(value: string | true | undefined): string[] {
  if (value === undefined || value === true) return [];
  return [
    ...new Set(
      value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
}

export function stringFlag(value: string | true | undefined): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
