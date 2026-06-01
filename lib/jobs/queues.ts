/**
 * BullMQ Queue instances + the type-safe enqueue helper — Plan P4.C027.
 *
 * One Queue per declared name. Lazy-instantiated on first use so
 * importing this module doesn't open Redis sockets when jobs are
 * disabled (the connection helper is also lazy, but skipping queue
 * creation entirely is the cleaner story).
 *
 * `enqueue(name, payload, opts?)` is the only call sites make. It
 * validates the payload against the queue's Zod schema then adds the
 * job. The compile-time mapping in JobPayloads pins which payload type
 * pairs with which queue name — a typo at a call site is a TS error
 * before runtime.
 */

import { type JobsOptions, Queue } from "bullmq";
import { getJobsConnectionOptions } from "@/lib/jobs/connection";
import {
  DEFAULT_JOB_OPTIONS,
  type JobPayloads,
  PAYLOAD_SCHEMAS,
  QUEUE_NAMES,
  type QueueName,
} from "@/lib/jobs/queues-schema";

const queues = new Map<QueueName, Queue>();

function getQueue(name: QueueName): Queue {
  const cached = queues.get(name);
  if (cached) return cached;
  const queue = new Queue(name, {
    connection: getJobsConnectionOptions(),
    defaultJobOptions: DEFAULT_JOB_OPTIONS as unknown as JobsOptions,
  });
  queues.set(name, queue);
  return queue;
}

/**
 * Type-safe enqueue. The Zod parse here is belt-and-suspenders —
 * TypeScript already guarantees the payload shape, but the worker on
 * the other side validates again before processing so a hand-crafted
 * Redis poke can't poison a queue.
 *
 * Returns the BullMQ job id so the caller can correlate logs.
 */
export async function enqueueToBullMq<N extends QueueName>(
  name: N,
  payload: JobPayloads[N],
  opts?: JobsOptions,
): Promise<string | undefined> {
  const schema = PAYLOAD_SCHEMAS[name];
  schema.parse(payload);
  const queue = getQueue(name);
  const job = await queue.add(jobNameFor(name), payload, opts);
  return job.id;
}

/**
 * Worker entry points read this to pull the right queue. Kept in this
 * module because Queue and Worker share the same connection, and the
 * worker's defaults pull from DEFAULT_JOB_OPTIONS.
 */
export { QUEUE_NAMES };

function jobNameFor(queueName: QueueName): string {
  // Strip the "haat:" prefix so the BullMQ job name reads cleanly in
  // Bull-Board (P4.C088) without the namespace duplicating in the UI.
  return queueName.replace(/^haat:/, "");
}

/** Test-only: gracefully close every queue so a fresh process can start. */
export async function _closeAllQueuesForTests(): Promise<void> {
  await Promise.all(Array.from(queues.values()).map((q) => q.close()));
  queues.clear();
}
