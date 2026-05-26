"use client";

/**
 * Route error boundary — Design System §12 voice. Plain English, never
 * technical, never blames the user. Logs to the console (Sentry in P1.C091).
 */

import { useEffect } from "react";
import { Button } from "@/components/ui/Button";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error); // Sentry transport wires in P1.C091
  }, [error]);

  return (
    <main className="bg-bone text-ink flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <h1 className="font-serif text-h2 mb-3">Something went sideways.</h1>
      <p className="text-body text-stone mb-8 max-w-sm">
        That's on us, not you. Try once more — and if it keeps happening, our team would like to
        know.
      </p>
      <div className="flex gap-3">
        <Button onClick={reset}>Try again</Button>
        <Button asChild variant="secondary">
          <a href="/">Back to haat</a>
        </Button>
      </div>
    </main>
  );
}
