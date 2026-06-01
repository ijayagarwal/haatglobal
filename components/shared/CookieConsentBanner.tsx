"use client";

import { useState, useTransition } from "react";
import { recordConsent } from "@/lib/consent/actions";

/**
 * Cookie consent banner — Plan P4.C078.
 *
 * Three CTAs:
 *   • Accept all
 *   • Reject (only necessary)
 *   • Customise → reveals checkboxes for analytics + marketing
 *
 * The server decides whether to render this at all (the storefront
 * layout omits it when the cookie is already present). Client side,
 * the banner posts to `recordConsent` + relies on revalidation to
 * disappear on the next render.
 */
export function CookieConsentBanner() {
  const [customise, setCustomise] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [hidden, setHidden] = useState(false);

  if (hidden) return null;

  function submit(preset: "accept_all" | "reject_all" | "custom") {
    const form = new FormData();
    form.set("preset", preset);
    if (preset === "custom") {
      if (analytics) form.set("analytics", "on");
      if (marketing) form.set("marketing", "on");
    }
    startTransition(async () => {
      const res = await recordConsent(undefined, form);
      if (res.ok) setHidden(true);
    });
  }

  return (
    <aside
      aria-label="Cookie consent"
      className="border-mist bg-paper text-ink fixed bottom-4 left-4 right-4 z-50 max-w-[640px] rounded-card border p-5 shadow-lg md:left-6 md:right-auto"
    >
      <h2 className="font-serif text-h4 mb-2">A note on cookies</h2>
      <p className="text-body-sm text-stone">
        We use a few essentials to keep your cart + currency steady. Optional ones help us learn
        what's working (analytics) or send you our editorial digest (marketing). Your call.
      </p>

      {customise && (
        <div className="border-mist mt-3 flex flex-col gap-2 border-t pt-3">
          <label className="text-body-sm flex items-center gap-2">
            <input type="checkbox" disabled checked className="accent-ink" />
            <span>
              <strong>Necessary</strong> — session, cart, currency. Always on.
            </span>
          </label>
          <label className="text-body-sm flex items-center gap-2">
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="accent-ink"
            />
            <span>
              <strong>Analytics</strong> — anonymised event counts. Helps us see what to fix.
            </span>
          </label>
          <label className="text-body-sm flex items-center gap-2">
            <input
              type="checkbox"
              checked={marketing}
              onChange={(e) => setMarketing(e.target.checked)}
              className="accent-ink"
            />
            <span>
              <strong>Marketing</strong> — editorial digest + product alerts. Opt-in.
            </span>
          </label>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => submit("accept_all")}
          disabled={pending}
          className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 rounded-card px-4 py-2 text-body-sm font-medium transition-colors"
        >
          Accept all
        </button>
        <button
          type="button"
          onClick={() => submit("reject_all")}
          disabled={pending}
          className="border-mist text-ink hover:border-ink disabled:opacity-50 rounded-card border px-4 py-2 text-body-sm font-medium transition-colors"
        >
          Reject
        </button>
        {customise ? (
          <button
            type="button"
            onClick={() => submit("custom")}
            disabled={pending}
            className="text-body-sm text-ink underline-offset-4 hover:underline disabled:opacity-50"
          >
            Save my choices
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCustomise(true)}
            className="text-body-sm text-stone underline-offset-4 hover:underline"
          >
            Customise
          </button>
        )}
      </div>
    </aside>
  );
}
