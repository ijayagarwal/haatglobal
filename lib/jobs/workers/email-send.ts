/**
 * Worker — Plan P4.C028.
 *
 * Drains the email-send queue. Each job is parsed against the typed
 * Zod schema before being handed to the shared `processEmailSendInline`
 * function — same handler the inline-fallback path uses, so a
 * behaviour change here ships both ways.
 *
 * Concurrency: 5 in-flight emails. Resend's free tier is 100/day so
 * this is well below the rate limit; higher tiers can lift this.
 * BullMQ enforces the limit per worker, so a single worker process
 * is enough until volume forces horizontal scaling.
 *
 * Failures: BullMQ applies the queue's exponential backoff
 * (DEFAULT_JOB_OPTIONS) automatically; this worker just needs to
 * THROW for failures the queue should retry. Inline-handler errors
 * naturally throw because `processEmailSendInline` doesn't swallow.
 */

import { Worker } from "bullmq";
import { getJobsConnectionOptions } from "@/lib/jobs/connection";
import { processEmailSendInline } from "@/lib/jobs/inline-handlers";
import { emailSendJobSchema, QUEUE_NAMES } from "@/lib/jobs/queues-schema";
import { log } from "@/lib/log";

export function startEmailSendWorker(): Worker {
  return new Worker(
    QUEUE_NAMES.emailSend,
    async (job) => {
      const payload = emailSendJobSchema.parse(job.data);
      await processEmailSendInline(payload);
      log.info(
        { jobId: job.id, kind: payload.kind, attempt: job.attemptsMade + 1 },
        "email-send worker processed",
      );
    },
    {
      connection: getJobsConnectionOptions(),
      concurrency: 5,
    },
  );
}
