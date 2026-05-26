/**
 * Error / event capture seam.
 *
 * Today: structured-log to lib/log. Tomorrow (when SENTRY_DSN is set):
 * delegate to @sentry/nextjs by swapping this file's implementation. Every
 * non-trivial catch / error boundary calls captureException() — the seams are
 * already in place across the codebase, so flipping to real Sentry is a
 * one-file change with zero call-site churn.
 *
 * Spec §11.2 (Sentry for backend errors).
 */

import { log } from "@/lib/log";

export type CaptureContext = Record<string, unknown>;

export function captureException(error: unknown, context: CaptureContext = {}): void {
  const err = error instanceof Error ? error : new Error(String(error));
  log.error(
    { name: err.name, message: err.message, stack: err.stack, ...context },
    "captured exception",
  );
}

export function captureMessage(message: string, context: CaptureContext = {}): void {
  log.warn({ ...context }, message);
}
