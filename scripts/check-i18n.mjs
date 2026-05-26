#!/usr/bin/env node
/**
 * i18n scanner (ADVISORY).
 *
 * Reports likely hardcoded JSX text that should eventually move into the en
 * bundle and be read via t(). Per the Phase-1 plan, full string migration is
 * deferred — so this is a guide, not a gate: it always exits 0 and prints a
 * per-file count of candidate strings.
 *
 * Heuristic (not an AST): JSX text between > and < containing a 2+ letter word.
 * Skips internal/showcase routes and obvious non-copy. False positives are
 * fine for an advisory tool. Run: npm run check:i18n
 */

import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SCAN_DIRS = ["app", "components"];
const SKIP_PATH = [
  join("app", "(design)"), // internal design showcase
  join("components", "ui"), // primitives carry little copy; migrate last
];
const SKIP_DIRS = new Set(["node_modules", ".next"]);

// JSX text node candidates: >text< with a 2+ letter word, excluding pure
// symbol/number/whitespace and common glyphs.
const JSX_TEXT = />\s*([^<>{}\n][^<>{}]*?)\s*</g;
const HAS_WORD = /[A-Za-z]{2,}/;
const GLYPH_ONLY = /^[\s·←→✓◆★—–·|/]+$/;

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (e.name.endsWith(".tsx")) out.push(p);
  }
  return out;
}

function candidates(file) {
  const src = readFileSync(file, "utf8");
  const found = [];
  let m;
  // biome-ignore lint/suspicious/noAssignInExpressions: standard regex exec loop
  while ((m = JSX_TEXT.exec(src)) !== null) {
    const text = m[1].trim();
    if (!text || !HAS_WORD.test(text) || GLYPH_ONLY.test(text)) continue;
    if (text.startsWith("{") || text.includes("t(")) continue;
    found.push(text.slice(0, 60));
  }
  return found;
}

let files = [];
for (const d of SCAN_DIRS) {
  files.push(...(await walk(join(ROOT, d))));
}
files = files.filter((f) => !SKIP_PATH.some((s) => f.includes(s)));

let total = 0;
const report = [];
for (const f of files) {
  const hits = candidates(f);
  if (hits.length) {
    total += hits.length;
    report.push({ file: relative(ROOT, f), count: hits.length });
  }
}

report.sort((a, b) => b.count - a.count);
console.log(`\ni18n scan (advisory) — ${total} candidate strings across ${report.length} files:\n`);
for (const r of report) console.log(`  ${String(r.count).padStart(3)}  ${r.file}`);
console.log(
  "\nThis is advisory. Migrate to t() incrementally; new surfaces should use t() from the start.\n",
);
process.exit(0);
