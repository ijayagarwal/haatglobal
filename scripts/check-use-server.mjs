#!/usr/bin/env node
/**
 * "use server" export guard.
 *
 * A module whose first statement is "use server" may export async functions
 * and type-only declarations, and nothing else. Export a plain const from one
 * and Next.js does not merely reject that line — it discards the module's
 * ENTIRE export list. Every other import from that file then resolves to
 * nothing, so one stray constant turns into a wall of "export X doesn't exist
 * in target module" errors pointing at innocent files.
 *
 * That is exactly how a deploy broke: `export const MAX_STORY_VIDEOS = 6` in
 * lib/seller/story-actions.ts produced 17 build errors across four components,
 * none of which had anything wrong with them.
 *
 * Neither `tsc --noEmit` nor Vitest enforces this rule. `next build` does, but
 * a full build is slow enough that it tends to be the thing that runs last —
 * or in CI, after the push. This check is instant, so it can run in the
 * pre-commit gate.
 *
 * Run: node scripts/check-use-server.mjs
 */

import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SCAN_DIRS = ["app", "lib", "components"];
const SKIP_DIRS = new Set(["node_modules", ".next", "dist", "build"]);

async function walk(dir) {
  const out = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

/**
 * True only when "use server" is the module's first real statement. A file
 * that merely mentions the string in a comment is an ordinary module.
 */
function isUseServerModule(src) {
  const firstStatement = src
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith("//") && !l.startsWith("*") && !l.startsWith("/*"));
  return firstStatement === '"use server";' || firstStatement === "'use server';";
}

// Exports that are legal in a "use server" module: async functions, and
// type-only declarations, which are erased before the directive is applied.
const LEGAL = /^export\s+(async\s+function|type\s|interface\s|default\s+async\s+function)/;
const ANY_EXPORT = /^export\s+(?!\*)(.+)/;

const offenders = [];

for (const dir of SCAN_DIRS) {
  for (const file of await walk(join(ROOT, dir))) {
    const src = readFileSync(file, "utf8");
    if (!isUseServerModule(src)) continue;

    const lines = src.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!ANY_EXPORT.test(line)) continue;
      if (LEGAL.test(line)) continue;
      // `export { x as y }` re-exports are also illegal here, but flagging the
      // common case (const/let/var/class/sync function) is what catches real
      // mistakes without false positives on type re-exports.
      if (/^export\s+(const|let|var|class|function\s)/.test(line)) {
        offenders.push({
          file: relative(ROOT, file),
          line: i + 1,
          text: line.slice(0, 90),
        });
      }
    }
  }
}

if (offenders.length === 0) {
  console.log('use-server guard passed — no non-async exports in "use server" modules.');
  process.exit(0);
}

console.error("\nuse-server guard FAILED\n");
console.error('These modules start with "use server", so they may only export async');
console.error("functions. A non-async export there wipes the module's entire export list");
console.error("and breaks every file that imports from it:\n");
for (const o of offenders) {
  console.error(`  ${o.file}:${o.line}`);
  console.error(`    ${o.text}`);
}
console.error("\nMove the value into a plain module and import it from both sides.");
console.error("See lib/seller/story-limits.ts for the shape.\n");
process.exit(1);
