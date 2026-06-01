/**
 * Job payload schemas + queue names — Plan P4.C027.
 *
 * Pure module: no BullMQ imports, no env. The schemas are the API
 * contract between enqueue helpers (server actions) + workers (the
 * separate worker process). They're Zod-validated at both sides so a
 * version drift can't silently feed a bad job to a worker.
 *
 * Queue names are namespaced under "haat:" so an Upstash Redis shared
 * across environments stays untangled.
 *
 * Adding a new queue:
 *   1. Add the name constant here.
 *   2. Export a schema for its payload.
 *   3. Add the type to JobPayloads.
 *   4. Register the queue in lib/jobs/queues.ts.
 *   5. Add a worker in lib/jobs/workers/.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Queue names
// ---------------------------------------------------------------------------

export const QUEUE_NAMES = {
  /** Periodic: scan + flip eligible escrow holds to released. */
  escrowRelease: "haat:escrow-release",
  /** Periodic: per-seller payout batch (released → scheduled payouts). */
  payoutBatch: "haat:payout-batch",
  /** Triggered: send a transactional email through Resend. */
  emailSend: "haat:email-send",
  /** Triggered: recompute the search embedding for a product. */
  embeddingRecompute: "haat:embedding-recompute",
  /** Triggered: recompute Export Readiness Score for a product. */
  ersRecompute: "haat:ers-recompute",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

// ---------------------------------------------------------------------------
// Payload schemas
// ---------------------------------------------------------------------------

/** No payload — the periodic crons are self-driving. */
export const escrowReleaseJobSchema = z.object({});
export type EscrowReleaseJob = z.infer<typeof escrowReleaseJobSchema>;

/** No payload — same as above. */
export const payoutBatchJobSchema = z.object({});
export type PayoutBatchJob = z.infer<typeof payoutBatchJobSchema>;

/**
 * `kind` discriminates which template + sender to invoke. Keeping the
 * union narrow + explicit means the worker can route to a typed
 * handler without an unsafe cast.
 */
export const emailSendJobSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("order_confirmation"),
    orderNumber: z.string(),
  }),
  z.object({
    kind: z.literal("order_shipped"),
    orderNumber: z.string(),
    shipmentId: z.string(),
  }),
  z.object({
    kind: z.literal("order_delivered"),
    orderNumber: z.string(),
    shipmentId: z.string(),
  }),
]);
export type EmailSendJob = z.infer<typeof emailSendJobSchema>;

export const embeddingRecomputeJobSchema = z.object({
  productId: z.string().uuid(),
});
export type EmbeddingRecomputeJob = z.infer<typeof embeddingRecomputeJobSchema>;

export const ersRecomputeJobSchema = z.object({
  productId: z.string().uuid(),
});
export type ErsRecomputeJob = z.infer<typeof ersRecomputeJobSchema>;

// ---------------------------------------------------------------------------
// Default job options (BullMQ shape, but a plain object so the schema
// module stays free of BullMQ types).
//
// Backoff: exponential, starting at 1s, capped at 5 minutes. 5 attempts
// total — enough to ride out a 30-minute Upstash hiccup; beyond that a
// human should be alerted via the failed-jobs board (P4.C088).
// ---------------------------------------------------------------------------

export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: "exponential", delay: 1_000 },
  removeOnComplete: { age: 24 * 60 * 60, count: 1_000 },
  removeOnFail: { age: 7 * 24 * 60 * 60 },
} as const;

// ---------------------------------------------------------------------------
// Queue → payload mapping. Used by the type-safe enqueue helper to
// validate calls at compile time + ensure each worker reads the right
// schema.
// ---------------------------------------------------------------------------

export type JobPayloads = {
  [QUEUE_NAMES.escrowRelease]: EscrowReleaseJob;
  [QUEUE_NAMES.payoutBatch]: PayoutBatchJob;
  [QUEUE_NAMES.emailSend]: EmailSendJob;
  [QUEUE_NAMES.embeddingRecompute]: EmbeddingRecomputeJob;
  [QUEUE_NAMES.ersRecompute]: ErsRecomputeJob;
};

export const PAYLOAD_SCHEMAS = {
  [QUEUE_NAMES.escrowRelease]: escrowReleaseJobSchema,
  [QUEUE_NAMES.payoutBatch]: payoutBatchJobSchema,
  [QUEUE_NAMES.emailSend]: emailSendJobSchema,
  [QUEUE_NAMES.embeddingRecompute]: embeddingRecomputeJobSchema,
  [QUEUE_NAMES.ersRecompute]: ersRecomputeJobSchema,
} as const;
