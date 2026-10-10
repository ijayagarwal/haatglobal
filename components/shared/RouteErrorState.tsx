"use client";

/**
 * Shared body for route error boundaries — Design System §12 voice. Plain
 * English, never technical, never blames the user. Rendered INSIDE a
 * section's layout (storefront, seller studio, admin) so the navigation
 * stays put and the person can carry on elsewhere.
 */

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { captureException } from "@/lib/observability/capture";

export function RouteErrorState({
  error,
  reset,
  boundary,
  homeHref = "/",
  homeLabel = "Back to haat",
}: {
  error: Error & { digest?: string };
  reset: () => void;
  /** Which section caught it, for the error report. */
  boundary: string;
  homeHref?: string;
  homeLabel?: string;
}) {
  useEffect(() => {
    captureException(error, { boundary, digest: error.digest });
  }, [error, boundary]);

  return (
    <section
      role="alert"
      className="text-ink mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center px-6 py-16 text-center"
    >
      <h1 className="font-serif text-h2 mb-3">Something went sideways.</h1>
      <p className="text-body text-stone mb-8 max-w-sm">
        That's on us, not you. Try once more — and if it keeps happening, our team would like to
        know.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={reset}>Try again</Button>
        <Button asChild variant="secondary">
          <a href={homeHref}>{homeLabel}</a>
        </Button>
      </div>
      {error.digest && (
        <p className="text-caption text-stone/70 mt-6 font-mono">Reference {error.digest}</p>
      )}
    </section>
  );
}
