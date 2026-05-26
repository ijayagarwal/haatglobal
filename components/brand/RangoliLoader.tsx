/**
 * <RangoliLoader /> — the only sanctioned "thinking" animation.
 *
 * Four madder dots in a rangoli arrangement pulsing in sequence. Design System
 * §13 reserves this for AI-generation moments (the AI Listing Creator's
 * "Writing your listing…"). Calm, considered — not a spinner. Honours
 * prefers-reduced-motion (the global override zeroes the animation).
 *
 * An optional cycling message communicates progress without a progress bar.
 */

import { cn } from "@/lib/utils";

export function RangoliLoader({
  message,
  size = 8,
  className,
}: {
  message?: string;
  size?: number;
  className?: string;
}) {
  // 4 dots, staggered pulse. Uses the shared `pulse` utility from Tailwind with
  // per-dot delays for the sequential rangoli feel.
  const delays = ["0ms", "200ms", "400ms", "600ms"];
  return (
    <div
      className={cn("flex flex-col items-center gap-4", className)}
      role="status"
      aria-live="polite"
    >
      <div className="grid grid-cols-2 gap-1.5" aria-hidden>
        {delays.map((delay) => (
          <span
            key={delay}
            className="bg-madder rounded-pill animate-pulse"
            style={{ width: size, height: size, animationDelay: delay, animationDuration: "1s" }}
          />
        ))}
      </div>
      {message && <p className="text-body-sm text-stone">{message}</p>}
      <span className="sr-only">{message ?? "Working…"}</span>
    </div>
  );
}
