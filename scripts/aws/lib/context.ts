/**
 * What every migrate.ts subcommand receives.
 */

import type { EnvMap } from "./config";

export type Ctx = {
  env: EnvMap;
  flags: Record<string, string | true>;
  verbose: boolean;
  /** Repository root (the folder holding drizzle/ and lib/). */
  repoRoot: string;
};

/** Subcommands return a process exit code: 0 = success / GO, 1 = failure / mismatch. */
export type Command = (ctx: Ctx) => Promise<number>;

export function log(message = ""): void {
  console.info(message);
}

export function heading(title: string): void {
  console.info(`\n== ${title} ==`);
}
