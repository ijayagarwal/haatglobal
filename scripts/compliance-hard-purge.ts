#!/usr/bin/env tsx
/**
 * Daily hard-purge sweep — Plan P6.C064.
 *
 * Invoke with `npm run compliance:purge` or schedule via Vercel
 * Cron / Supabase Edge Function / haat BullMQ daily. Exits with
 * code 0 on success (even if zero rows purged); non-zero if any
 * individual purge errored so the cron's failure-alert fires.
 */

import { runHardPurge } from "@/lib/compliance/hard-purge";

async function main() {
  const result = await runHardPurge();
  console.log(
    `hard-purge complete — scanned=${result.scanned} purged=${result.purged} errored=${result.errored}`,
  );
  if (result.errored > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("[hard-purge] fatal:", err);
  process.exitCode = 1;
});
