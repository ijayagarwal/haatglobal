/**
 * BullMQ worker entry point — Plan P4.C028.
 *
 * Run with `npm run worker` (or `node` against the compiled output).
 * Spawns one Worker per declared queue, all sharing the same Redis
 * connection from `lib/jobs/connection.ts`.
 *
 * Operational notes:
 *   • This must run as a long-lived process, separate from the
 *     Next.js dev/prod server. Vercel doesn't host this; deploy to
 *     Render / Railway / Fly / a Supabase Edge cron (for the
 *     periodic queues only).
 *   • JOBS_ENABLED must be `true` + REDIS_URL must point at a real
 *     Upstash instance. The script exits non-zero if either is
 *     missing.
 *   • SIGINT / SIGTERM trigger a graceful close — every worker
 *     drains its in-flight job before the process exits.
 *
 * Adding a new worker: import + start it in `startAllWorkers`, then
 * register it for shutdown. The compile-time JobPayloads mapping
 * ensures the worker's payload schema matches enqueue call sites.
 */

import "dotenv/config";
import type { Worker } from "bullmq";
import { areJobsEnabled } from "@/lib/jobs/connection";
import { startEmailSendWorker } from "@/lib/jobs/workers/email-send";
import { startEscrowReleaseWorker } from "@/lib/jobs/workers/escrow-release";
import { startPayoutBatchWorker } from "@/lib/jobs/workers/payout-batch";
import { log } from "@/lib/log";

async function main() {
  if (!areJobsEnabled()) {
    console.error(
      "✗ JOBS_ENABLED is false. Set JOBS_ENABLED=true + REDIS_URL in .env.local before running `npm run worker`.",
    );
    process.exit(1);
  }

  const workers: Worker[] = [
    startEmailSendWorker(),
    startEscrowReleaseWorker(),
    startPayoutBatchWorker(),
  ];
  log.info({ count: workers.length }, "haat workers started");

  // Per-worker failure logging — BullMQ surfaces error events here.
  for (const w of workers) {
    w.on("failed", (job, err) => {
      log.warn(
        {
          queue: w.name,
          jobId: job?.id,
          attempt: job?.attemptsMade,
          err: err.message,
        },
        "job failed",
      );
    });
    w.on("error", (err) => {
      log.warn({ queue: w.name, err: err.message }, "worker error");
    });
  }

  // Graceful shutdown — drain in-flight jobs before exiting.
  const shutdown = async (signal: NodeJS.Signals) => {
    log.info({ signal }, "shutdown signal received; draining workers");
    await Promise.all(workers.map((w) => w.close()));
    log.info({}, "workers drained; exiting");
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("worker process failed at boot:", err);
  process.exit(1);
});
