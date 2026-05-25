#!/usr/bin/env node
/**
 * brass-guard — enforces that haat's reserved BRASS colour is used ONLY by the
 * GI Tag stamp component.
 *
 * Design System v2 §05: "Brass belongs only to GI Tag. No 'premium' buttons,
 * no decoration, no badges. Dilution kills trust."
 *
 * This script greps every source file for brass Tailwind utilities
 * (bg-brass, text-brass, border-brass, etc.) and fails CI if any appear
 * outside the allowlist below. Runs in `npm run check` and pre-commit.
 *
 * To legitimately add brass somewhere new, you must add the file to ALLOWLIST
 * here — which forces a deliberate code-review conversation.
 */

import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();

// Files permitted to reference brass utilities. Anything else is a violation.
const ALLOWLIST = new Set(
  [
    "components/brand/GITagStamp.tsx", // the ONE sanctioned consumer
    "tokens/colors.ts", // palette definition
    "app/globals.css", // @theme token definition
    "scripts/check-brass.mjs", // this guard (references brass in strings)
  ].map((p) => p.split("/").join(sep)),
);

// Matches Tailwind colour utilities targeting brass: bg-brass, text-brass-l,
// border-brass, ring-brass, etc. (with optional -l tint and opacity modifier).
const BRASS_UTILITY =
  /\b(?:bg|text|border|ring|fill|stroke|from|to|via|decoration|outline|divide|shadow|accent|caret)-brass(?:-l)?\b/;

const SOURCE_EXT = /\.(tsx?|css)$/;
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "dist", "build", "coverage"]);

async function walk(dir) {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      out.push(...(await walk(join(dir, entry.name))));
    } else if (SOURCE_EXT.test(entry.name)) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

const files = await walk(ROOT);
const violations = [];

for (const file of files) {
  const rel = relative(ROOT, file);
  if (ALLOWLIST.has(rel)) continue;
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (BRASS_UTILITY.test(line)) {
      violations.push(`${rel}:${i + 1}  ${line.trim()}`);
    }
  });
}

if (violations.length > 0) {
  console.error("\n✗ brass-guard FAILED — brass is reserved for the GI Tag stamp.\n");
  for (const v of violations) console.error(`  ${v}`);
  console.error(
    "\nUse <GITagStamp /> instead. If this is a genuine new GI surface, add the\nfile to ALLOWLIST in scripts/check-brass.mjs (requires review).\n",
  );
  process.exit(1);
}

console.log("✓ brass-guard passed — brass used only by the GI Tag stamp.");
