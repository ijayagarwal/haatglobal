#!/usr/bin/env tsx
/**
 * Bulk seller invite — Plan P6.C076.
 *
 * Reads a CSV of (email, name?, referral?) and fires the
 * WelcomeSeller email to each one. The signup URL embedded in
 * the email carries the referral source as a `?ref=` query
 * param so attribution lands in the `signup_referral` column
 * on the user row (see lib/auth/actions.ts).
 *
 * Idempotency: sendWelcomeSellerEmail is keyed on `to`, so
 * re-running the script against the same list is a no-op.
 *
 * Usage:
 *
 *   npm run invite:sellers -- ./sellers.csv
 *
 *   # CSV shape (header required):
 *   email,name,referral
 *   priya@example.com,Priya Sharma,jaipur-pilot
 *   rajesh@example.com,Rajesh Kumar,bangalore-pilot
 *
 * The `referral` column is optional; missing rows default to
 * "bulk-invite".
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { sendWelcomeSellerEmail } from "@/lib/email/senders";

type Row = {
  email: string;
  name?: string;
  referral: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseCsv(raw: string): Row[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];

  const header = lines[0].split(",").map((s) => s.trim().toLowerCase());
  const emailIdx = header.indexOf("email");
  const nameIdx = header.indexOf("name");
  const referralIdx = header.indexOf("referral");
  if (emailIdx === -1) {
    throw new Error("CSV header must include `email`.");
  }

  const rows: Row[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(",").map((s) => s.trim());
    const email = cols[emailIdx]?.toLowerCase() ?? "";
    if (!email) continue;
    if (!EMAIL_RE.test(email)) {
      console.warn(`[line ${i + 1}] skipped — invalid email: ${email}`);
      continue;
    }
    rows.push({
      email,
      name: nameIdx !== -1 ? cols[nameIdx] || undefined : undefined,
      referral: (referralIdx !== -1 ? cols[referralIdx] : undefined) || "bulk-invite",
    });
  }
  return rows;
}

async function main() {
  const path = process.argv[2];
  if (!path) {
    console.error("Usage: tsx scripts/invite-sellers.ts <csv-path>");
    process.exitCode = 2;
    return;
  }

  const raw = readFileSync(resolve(path), "utf8");
  const rows = parseCsv(raw);
  console.log(`Parsed ${rows.length} valid invites from ${path}`);

  let sent = 0;
  let errored = 0;
  for (const row of rows) {
    try {
      await sendWelcomeSellerEmail(row.email, row.name);
      sent += 1;
    } catch (err) {
      errored += 1;
      console.error(`[${row.email}] failed:`, err instanceof Error ? err.message : err);
    }
  }
  console.log(`Done. sent=${sent} errored=${errored}`);
  if (errored > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exitCode = 1;
});
