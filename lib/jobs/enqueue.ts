/**
 * High-level enqueue helpers — Plan P4.C027/C029.
 *
 * These are the only functions server actions / route handlers should
 * call. Each one:
 *
 *   • When JOBS_ENABLED=true → pushes a typed payload to BullMQ via
 *     `enqueueToBullMq`. The worker process picks it up + processes
 *     with retry/backoff per DEFAULT_JOB_OPTIONS.
 *   • When JOBS_ENABLED=false → runs the same handler inline in a
 *     fire-and-forget IIFE. The caller doesn't wait, just like the
 *     Phase 3 email-send pattern.
 *
 * The split keeps every call site identical across modes — switching
 * env flips behaviour, not code.
 *
 * `enqueueEmailSend` is the only one wired in this stretch; the other
 * helpers exist so future stretches drop into a uniform shape.
 */

import { areJobsEnabled } from "@/lib/jobs/connection";
import { processEmailSendInline } from "@/lib/jobs/inline-handlers";
import { enqueueToBullMq } from "@/lib/jobs/queues";
import {
  type EmailSendJob,
  type EmbeddingRecomputeJob,
  type ErsRecomputeJob,
  QUEUE_NAMES,
} from "@/lib/jobs/queues-schema";
import { log } from "@/lib/log";

/**
 * Send a transactional email. In production with JOBS_ENABLED=true,
 * the worker picks this up + retries on failure. In dev (or any
 * deployment without Redis) it runs inline + swallows errors so a
 * Resend hiccup doesn't break the calling flow.
 */
export async function enqueueEmailSend(payload: EmailSendJob): Promise<void> {
  if (areJobsEnabled()) {
    const jobId = await enqueueToBullMq(QUEUE_NAMES.emailSend, payload);
    log.info({ jobId, kind: payload.kind }, "email enqueued");
    return;
  }
  // Inline fallback — same fire-and-forget shape Phase 3 used.
  void processEmailSendInline(payload).catch((err) => {
    log.warn(
      { err: err instanceof Error ? err.message : String(err), kind: payload.kind },
      "inline email send threw",
    );
  });
}

/** Stub for P4.C087 / Phase 5: recompute embedding when a product
 *  is edited. Inline fallback is a no-op today because the embeddings
 *  pipeline still runs synchronously inside publish. */
export async function enqueueEmbeddingRecompute(payload: EmbeddingRecomputeJob): Promise<void> {
  if (areJobsEnabled()) {
    await enqueueToBullMq(QUEUE_NAMES.embeddingRecompute, payload);
    return;
  }
  log.info({ productId: payload.productId }, "embedding recompute skipped (jobs disabled)");
}

/** Stub for tier-promotion-triggered ERS rescores. Inline fallback
 *  is a no-op because ERS already recomputes on every product edit. */
export async function enqueueErsRecompute(payload: ErsRecomputeJob): Promise<void> {
  if (areJobsEnabled()) {
    await enqueueToBullMq(QUEUE_NAMES.ersRecompute, payload);
    return;
  }
  log.info({ productId: payload.productId }, "ers recompute skipped (jobs disabled)");
}
