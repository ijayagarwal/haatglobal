#!/usr/bin/env node
/**
 * Logical-CSS guard — Plan P6.C033.
 *
 * AGENTS.md hard rule: CSS logical properties only (`ms-*`, `me-*`,
 * `ps-*`, `pe-*`, `text-start`, `text-end`). Physical equivalents
 * (`ml-*`, `mr-*`, `pl-*`, `pr-*`, `text-left`, `text-right`)
 * break the RTL flag flip we want to land Hindi / Arabic on later.
 *
 * Scans tsx + ts + css under app/ + components/. Allowlist: id
 * attributes (e.g. `id="ml-email"`) and import paths can include
 * "ml-" / "mr-" substrings legitimately. We grep for the class
 * use as a whole token only.
 *
 * Exits non-zero on any violation so CI fails the PR.
 */

import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

const ROOT = process.cwd();
const SCAN_DIRS = ["app", "components"];
const SKIP_DIRS = new Set(["node_modules", ".next"]);
const EXTENSIONS = new Set([".tsx", ".ts", ".css"]);

// Each pattern targets a Tailwind class use (preceded by whitespace,
// quote, or the start of a className token; followed by a number,
// brace, or whitespace). This excludes substrings inside ids /
// import paths.
const PATTERNS = [
  { re: /(?:^|[\s"'])ml-\d/g, name: "ml-N (use ms-N)" },
  { re: /(?:^|[\s"'])mr-\d/g, name: "mr-N (use me-N)" },
  { re: /(?:^|[\s"'])pl-\d/g, name: "pl-N (use ps-N)" },
  { re: /(?:^|[\s"'])pr-\d/g, name: "pr-N (use pe-N)" },
  { re: /(?:^|[\s"'])text-left(?:\s|"|'|$)/g, name: "text-left (use text-start)" },
  { re: /(?:^|[\s"'])text-right(?:\s|"|'|$)/g, name: "text-right (use text-end)" },
  // Positional left/right on absolute / fixed elements (P6.C052).
  // Tailwind ships start-* and end-* logical equivalents.
  // Allowed: -left-N (negative offsets, rare on icon overlays);
  // catch only the unprefixed forms.
  { re: /(?:^|[\s"'])left-\d/g, name: "left-N (use start-N)" },
  { re: /(?:^|[\s"'])right-\d/g, name: "right-N (use end-N)" },
  { re: /(?:^|[\s"'])left-0(?:\s|"|'|$)/g, name: "left-0 (use start-0)" },
  { re: /(?:^|[\s"'])right-0(?:\s|"|'|$)/g, name: "right-0 (use end-0)" },
  { re: /(?:^|[\s"'])left-auto(?:\s|"|'|$)/g, name: "left-auto (use start-auto)" },
  { re: /(?:^|[\s"'])right-auto(?:\s|"|'|$)/g, name: "right-auto (use end-auto)" },
  // CSS property form in style strings / globals.css
  { re: /margin-left:/g, name: "margin-left: (use margin-inline-start)" },
  { re: /margin-right:/g, name: "margin-right: (use margin-inline-end)" },
  { re: /padding-left:/g, name: "padding-left: (use padding-inline-start)" },
  { re: /padding-right:/g, name: "padding-right: (use padding-inline-end)" },
];

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else {
      const dot = e.name.lastIndexOf(".");
      const ext = dot >= 0 ? e.name.slice(dot) : "";
      if (EXTENSIONS.has(ext)) out.push(p);
    }
  }
  return out;
}

const violations = [];
for (const dir of SCAN_DIRS) {
  const files = await walk(join(ROOT, dir));
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    for (const { re, name } of PATTERNS) {
      re.lastIndex = 0;
      const matches = src.match(re);
      if (matches) {
        for (const m of matches) {
          violations.push({
            file: file.replace(ROOT + "\\", "").replace(ROOT + "/", ""),
            token: m.trim(),
            name,
          });
        }
      }
    }
  }
}

if (violations.length === 0) {
  console.log("logical-css guard passed — no physical-CSS shortcuts found.");
  process.exit(0);
}

console.error(`logical-css guard found ${violations.length} violation(s):\n`);
for (const v of violations) {
  console.error(`  ${v.file}`);
  console.error(`    ${v.name}  ←  matched "${v.token}"`);
}
console.error("\nReplace with the logical equivalent (ms-/me-/ps-/pe-/text-start/text-end).");
process.exit(1);
