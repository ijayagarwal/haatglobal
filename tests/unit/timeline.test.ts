import { describe, expect, it } from "vitest";
import {
  buildTimeline,
  currentStepIndex,
  type ShipmentStatus,
  type TimelineStep,
} from "@/lib/orders/timeline";

function summary(steps: TimelineStep[]) {
  return steps.map((s) => `${s.key}:${s.state}`).join(" ");
}

describe("currentStepIndex", () => {
  it("maps every status to a step index", () => {
    expect(currentStepIndex("pending_pack")).toBe(0);
    expect(currentStepIndex("packed")).toBe(1);
    expect(currentStepIndex("shipped")).toBe(2);
    expect(currentStepIndex("in_transit")).toBe(3);
    expect(currentStepIndex("out_for_delivery")).toBe(5); // skips customs
    // delivered intentionally maps past the last index (6) so every step
    // renders `done` — the package isn't "currently being delivered".
    expect(currentStepIndex("delivered")).toBe(7);
  });

  it("collapses exception + cancelled to 0 (banner handles them)", () => {
    expect(currentStepIndex("exception")).toBe(0);
    expect(currentStepIndex("cancelled")).toBe(0);
  });
});

describe("buildTimeline", () => {
  it("renders 7 steps in the spec order", () => {
    const steps = buildTimeline("pending_pack");
    expect(steps.map((s) => s.key)).toEqual([
      "placed",
      "packed",
      "shipped",
      "in_transit",
      "customs",
      "out_for_delivery",
      "delivered",
    ]);
  });

  it("pending_pack: Placed is current, everything after is upcoming", () => {
    const steps = buildTimeline("pending_pack");
    expect(steps[0].state).toBe("current");
    expect(steps.slice(1).every((s) => s.state === "upcoming")).toBe(true);
  });

  it("shipped: Placed + Packed done, Shipped current", () => {
    const steps = buildTimeline("shipped");
    expect(steps[0].state).toBe("done");
    expect(steps[1].state).toBe("done");
    expect(steps[2].state).toBe("current");
    expect(steps[3].state).toBe("upcoming"); // in transit
    expect(steps[4].state).toBe("upcoming"); // customs
  });

  it("in_transit: Customs renders upcoming (not yet cleared)", () => {
    const steps = buildTimeline("in_transit");
    const customs = steps.find((s) => s.key === "customs");
    expect(customs?.state).toBe("upcoming");
    expect(steps.find((s) => s.key === "in_transit")?.state).toBe("current");
  });

  it("out_for_delivery: Customs flips to done", () => {
    const steps = buildTimeline("out_for_delivery");
    expect(steps.find((s) => s.key === "customs")?.state).toBe("done");
    expect(steps.find((s) => s.key === "in_transit")?.state).toBe("done");
    expect(steps.find((s) => s.key === "out_for_delivery")?.state).toBe("current");
  });

  it("delivered: every step is done", () => {
    const steps = buildTimeline("delivered");
    expect(steps.every((s) => s.state === "done")).toBe(true);
  });

  it("exception lights up only Placed (banner above carries the alert)", () => {
    const steps = buildTimeline("exception");
    expect(steps[0].state).toBe("current");
    expect(steps.slice(1).every((s) => s.state === "upcoming")).toBe(true);
  });

  it("snapshot — full progression reads honestly", () => {
    const statuses: ShipmentStatus[] = [
      "pending_pack",
      "packed",
      "shipped",
      "in_transit",
      "out_for_delivery",
      "delivered",
    ];
    const lines = statuses.map((s) => `${s.padEnd(18)}→ ${summary(buildTimeline(s))}`);
    expect(lines).toMatchInlineSnapshot(`
      [
        "pending_pack      → placed:current packed:upcoming shipped:upcoming in_transit:upcoming customs:upcoming out_for_delivery:upcoming delivered:upcoming",
        "packed            → placed:done packed:current shipped:upcoming in_transit:upcoming customs:upcoming out_for_delivery:upcoming delivered:upcoming",
        "shipped           → placed:done packed:done shipped:current in_transit:upcoming customs:upcoming out_for_delivery:upcoming delivered:upcoming",
        "in_transit        → placed:done packed:done shipped:done in_transit:current customs:upcoming out_for_delivery:upcoming delivered:upcoming",
        "out_for_delivery  → placed:done packed:done shipped:done in_transit:done customs:done out_for_delivery:current delivered:upcoming",
        "delivered         → placed:done packed:done shipped:done in_transit:done customs:done out_for_delivery:done delivered:done",
      ]
    `);
  });
});
