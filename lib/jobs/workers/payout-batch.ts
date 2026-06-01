/**
 * Worker — Plan P4.C028.
 *
 * Drains the payout-batch queue. Same body as the cron route at
 * /api/v1/cron/payouts-batch — kept here so ops can fire payout runs
 * via the job board without coordinating with the cron config.
 */

import { Worker } from "bullmq";
import { getJobsConnectionOptions } from "@/lib/jobs/connection";
import { payoutBatchJobSchema, QUEUE_NAMES } from "@/lib/jobs/queues-schema";
import { log } from "@/lib/log";
import { runPayoutBatch } from "@/lib/payouts/batch";

export function startPayoutBatchWorker(): Worker {
  return new Worker(
    QUEUE_NAMES.payoutBatch,
    async (job) => {
      payoutBatchJobSchema.parse(job.data);
      const summary = await runPayoutBatch();
      log.info({ jobId: job.id, summary }, "payout-batch worker processed");
    },
    {
      connection: getJobsConnectionOptions(),
      concurrency: 1,
    },
  );
}
