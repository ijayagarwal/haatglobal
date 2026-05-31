import { Check, CircleNotch } from "@phosphor-icons/react/dist/ssr";
import { buildTimeline, type ShipmentStatus } from "@/lib/orders/timeline";

/**
 * <ShipmentTimeline /> — Design System v2 §09 B-05 vertical timeline.
 *
 * 7 steps (Placed → Packed → Shipped → In transit → Customs → Out for
 * delivery → Delivered). Per-step state via `lib/orders/timeline.ts`:
 *
 *   done     — ink dot with a check, ink connector beneath
 *   current  — madder ring around an empty dot, ink connector above only
 *   upcoming — stone outline dot, stone connector
 *
 * Exception / cancelled don't render here — the parent puts a banner above
 * the timeline. Customs is informational at MVP (real carrier webhooks
 * land in P4.C046 with proper transition events).
 */
export function ShipmentTimeline({
  status,
  packedAt,
  shippedAt,
  deliveredAt,
}: {
  status: ShipmentStatus;
  packedAt?: Date | null;
  shippedAt?: Date | null;
  deliveredAt?: Date | null;
}) {
  const steps = buildTimeline(status);
  const stampFor = (key: string): string | null => {
    if (key === "packed" && packedAt) return formatStamp(packedAt);
    if (key === "shipped" && shippedAt) return formatStamp(shippedAt);
    if (key === "delivered" && deliveredAt) return formatStamp(deliveredAt);
    return null;
  };

  return (
    <ol className="flex flex-col" aria-label="Shipment progress">
      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        const stamp = stampFor(step.key);
        return (
          <li key={step.key} className="relative flex items-start gap-4 pb-6 last:pb-0">
            {/* Vertical connector (drawn from the dot down to the next
                row). Skipped on the last step. */}
            {!isLast && (
              <span
                aria-hidden
                className={
                  step.state === "done"
                    ? "bg-ink absolute start-[11px] top-6 -bottom-0 w-px"
                    : "bg-mist absolute start-[11px] top-6 -bottom-0 w-px"
                }
              />
            )}

            <Dot state={step.state} />

            <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
              <p
                className={
                  step.state === "current"
                    ? "text-ink text-body font-medium"
                    : step.state === "done"
                      ? "text-ink text-body"
                      : "text-stone text-body"
                }
              >
                {step.label}
              </p>
              {stamp && step.state !== "upcoming" && (
                <p className="text-caption text-stone tabular-nums">{stamp}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Dot({ state }: { state: "done" | "current" | "upcoming" | "skipped" }) {
  if (state === "done") {
    return (
      <span
        aria-hidden
        className="bg-ink text-paper relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-pill"
      >
        <Check size={12} weight="bold" />
      </span>
    );
  }
  if (state === "current") {
    return (
      <span
        aria-hidden
        className="border-madder bg-paper text-madder relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-pill border-2"
      >
        <CircleNotch size={12} weight="bold" className="animate-spin motion-reduce:animate-none" />
      </span>
    );
  }
  // upcoming / skipped
  return (
    <span
      aria-hidden
      className="border-mist bg-paper relative z-10 h-6 w-6 shrink-0 rounded-pill border-2"
    />
  );
}

function formatStamp(d: Date): string {
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
