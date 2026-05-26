"use client";

/**
 * Global error boundary — catches errors in the root layout itself. Must
 * render its own <html>/<body>. Minimal by necessity (the app shell failed).
 */

import { useEffect } from "react";
import { captureException } from "@/lib/observability/capture";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    captureException(error, { boundary: "global", digest: error.digest });
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          backgroundColor: "#F5F1EA",
          color: "#14110C",
          fontFamily: "Georgia, serif",
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "24px",
        }}
      >
        <h1 style={{ fontSize: "34px", fontWeight: 400, margin: "0 0 12px" }}>haat</h1>
        <p style={{ fontSize: "16px", color: "#7A7268", maxWidth: "24rem", margin: "0 0 24px" }}>
          We hit an unexpected problem loading the page. Please try again.
        </p>
        <button
          type="button"
          onClick={reset}
          style={{
            backgroundColor: "#14110C",
            color: "#F5F1EA",
            border: "none",
            borderRadius: "3px",
            padding: "12px 24px",
            fontSize: "15px",
            cursor: "pointer",
          }}
        >
          Try again
        </button>
      </body>
    </html>
  );
}
