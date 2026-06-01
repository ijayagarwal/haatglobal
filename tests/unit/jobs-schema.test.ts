/**
 * Job payload schemas + queue config tests — Plan P4.C030.
 *
 * The schemas are the API contract between enqueue helpers and
 * workers, so a regression here is a runtime contract break. The
 * default retry config doubles as production policy — pinning the
 * values keeps drift visible in PRs.
 */

import { describe, expect, it } from "vitest";
import {
  DEFAULT_JOB_OPTIONS,
  emailSendJobSchema,
  embeddingRecomputeJobSchema,
  ersRecomputeJobSchema,
  escrowReleaseJobSchema,
  PAYLOAD_SCHEMAS,
  payoutBatchJobSchema,
  QUEUE_NAMES,
} from "@/lib/jobs/queues-schema";

describe("QUEUE_NAMES", () => {
  it("namespaces every queue under haat:", () => {
    for (const name of Object.values(QUEUE_NAMES)) {
      expect(name.startsWith("haat:")).toBe(true);
    }
  });

  it("has stable names for the five declared queues", () => {
    expect(QUEUE_NAMES.escrowRelease).toBe("haat:escrow-release");
    expect(QUEUE_NAMES.payoutBatch).toBe("haat:payout-batch");
    expect(QUEUE_NAMES.emailSend).toBe("haat:email-send");
    expect(QUEUE_NAMES.embeddingRecompute).toBe("haat:embedding-recompute");
    expect(QUEUE_NAMES.ersRecompute).toBe("haat:ers-recompute");
  });
});

describe("escrowReleaseJobSchema", () => {
  it("accepts an empty object (no payload)", () => {
    expect(escrowReleaseJobSchema.parse({})).toEqual({});
  });
});

describe("payoutBatchJobSchema", () => {
  it("accepts an empty object", () => {
    expect(payoutBatchJobSchema.parse({})).toEqual({});
  });
});

describe("emailSendJobSchema", () => {
  it("accepts an order_confirmation payload", () => {
    const parsed = emailSendJobSchema.parse({
      kind: "order_confirmation",
      orderNumber: "HAT-2026-000001",
    });
    expect(parsed.kind).toBe("order_confirmation");
  });

  it("accepts an order_shipped payload with shipmentId", () => {
    const parsed = emailSendJobSchema.parse({
      kind: "order_shipped",
      orderNumber: "HAT-2026-000001",
      shipmentId: "ship-uuid",
    });
    expect(parsed.kind).toBe("order_shipped");
  });

  it("accepts an order_delivered payload", () => {
    const parsed = emailSendJobSchema.parse({
      kind: "order_delivered",
      orderNumber: "HAT-2026-000001",
      shipmentId: "ship-uuid",
    });
    expect(parsed.kind).toBe("order_delivered");
  });

  it("rejects an unknown kind", () => {
    expect(() => emailSendJobSchema.parse({ kind: "marketing_blast", orderNumber: "x" })).toThrow();
  });

  it("rejects order_shipped missing the shipmentId", () => {
    expect(() => emailSendJobSchema.parse({ kind: "order_shipped", orderNumber: "x" })).toThrow();
  });
});

describe("embedding + ers recompute schemas", () => {
  it("require a UUID productId", () => {
    expect(() => embeddingRecomputeJobSchema.parse({ productId: "not-a-uuid" })).toThrow();
    expect(() => ersRecomputeJobSchema.parse({ productId: "not-a-uuid" })).toThrow();
  });

  it("accept a real UUID", () => {
    // Zod 4's .uuid() validates v1-v8 specifically — the 3rd group must
    // start with 1-8. Real product UUIDs from Drizzle are v4 (3rd group
    // starts with 4); use one that satisfies the validator.
    const uuid = "550e8400-e29b-41d4-a716-446655440000";
    expect(embeddingRecomputeJobSchema.parse({ productId: uuid }).productId).toBe(uuid);
    expect(ersRecomputeJobSchema.parse({ productId: uuid }).productId).toBe(uuid);
  });
});

describe("PAYLOAD_SCHEMAS map", () => {
  it("registers one schema per queue", () => {
    for (const name of Object.values(QUEUE_NAMES)) {
      expect(PAYLOAD_SCHEMAS[name]).toBeDefined();
    }
  });
});

describe("DEFAULT_JOB_OPTIONS", () => {
  it("retries up to 5 attempts so transient Resend / network blips ride out", () => {
    expect(DEFAULT_JOB_OPTIONS.attempts).toBe(5);
  });

  it("uses exponential backoff starting at 1s", () => {
    expect(DEFAULT_JOB_OPTIONS.backoff.type).toBe("exponential");
    expect(DEFAULT_JOB_OPTIONS.backoff.delay).toBe(1_000);
  });

  it("retains failed jobs for 7 days for the job board to surface", () => {
    expect(DEFAULT_JOB_OPTIONS.removeOnFail.age).toBe(7 * 24 * 60 * 60);
  });

  it("cleans completed jobs after 24h to keep Redis lean", () => {
    expect(DEFAULT_JOB_OPTIONS.removeOnComplete.age).toBe(24 * 60 * 60);
  });
});
