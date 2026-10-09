"use client";

import { RouteErrorState } from "@/components/shared/RouteErrorState";

/** Storefront errors render inside the storefront layout — nav and footer stay. */
export default function StorefrontError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteErrorState error={error} reset={reset} boundary="storefront" />;
}
