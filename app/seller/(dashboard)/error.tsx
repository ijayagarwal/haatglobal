"use client";

import { RouteErrorState } from "@/components/shared/RouteErrorState";

/** Seller studio errors keep the studio navigation on screen. */
export default function SellerStudioError({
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
      boundary="seller"
      homeHref="/seller"
      homeLabel="Back to your studio"
    />
  );
}
