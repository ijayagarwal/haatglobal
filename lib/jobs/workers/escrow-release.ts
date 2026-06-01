/**
 * Worker — Plan P4.C028.
 *
 * Drains the escrow-release queue. Each job runs the same
 * releaseEligibleHolds() the cron route runs — workers are just an
 * alternative trigger surface so the cron config can move from
 * Vercel Cron to a BullMQ repeatable job when ops want job-board
 * visibility into runs.
 */

import { Worker } from "bullmq";
import { releaseEligibleHolds, summariseTotalsByCurrency } from "@/lib/escrow/release";
import { getJobsConnectionOptions } from "@/lib/jobs/connection";
import { escrowReleaseJobSchema, QUEUE_NAMES } from "@/lib/jobs/queues-schema";
import { log } from "@/lib/log";

export function startEscrowReleaseWorker(): Worker {
  return new Worker(
    QUEUE_NAMES.escrowRelease,
    async (job) => {
      escrowReleaseJobSchema.parse(job.data);
      const released = await releaseEligibleHolds();
      log.info(
        {
          jobId: job.id,
          released: released.length,
          totalsByCurrency: summariseTotalsByCurrency(released),
        },
        "escrow-release worker processed",
      );
    },
    {
      connection: getJobsConnectionOptions(),
      // Single-flight — there's no benefit to running two escrow
      // release passes in parallel (the SQL UPDATE serialises rows
      // anyway), and forcing one keeps logs readable.
      concurrency: 1,
    },
  );
}
