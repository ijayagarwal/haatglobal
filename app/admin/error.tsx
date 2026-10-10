"use client";

import { RouteErrorState } from "@/components/shared/RouteErrorState";

/** Admin errors keep the admin navigation, so one broken page isn't a dead end. */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteErrorState
      error={error}
      reset={reset}
      boundary="admin"
      homeHref="/admin"
      homeLabel="Back to the overview"
    />
  );
}
