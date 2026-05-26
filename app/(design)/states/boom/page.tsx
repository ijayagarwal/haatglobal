/**
 * Deliberately throws — used to verify the route error boundary (app/error.tsx)
 * catches and renders the brand-voice fallback. Internal/dev reference.
 *
 * force-dynamic so it throws at REQUEST time (exercising the runtime boundary),
 * not during the static prerender (which would fail the build).
 */
export const dynamic = "force-dynamic";

export default function BoomPage() {
  throw new Error("Intentional error to exercise the error boundary.");
}
