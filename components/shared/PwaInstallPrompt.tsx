"use client";

/**
 * PWA installation surface — Plan P6.C038 + C039.
 *
 * Two responsibilities, both client-only:
 *
 *   1. Register the service worker (`/sw.js`) on mount, scope "/".
 *      Idempotent — calling .register on an already-registered URL
 *      is a no-op.
 *   2. Watch for the `beforeinstallprompt` event (Android Chrome,
 *      Edge). The event fires only when the install criteria are
 *      met (manifest + SW + HTTPS). We stash the event and wait
 *      until the visitor has had at least two sessions before
 *      surfacing the prompt — first-timers shouldn't be ambushed.
 *
 * Session count lives in localStorage so it survives across
 * cold-loads. The "dismissed" flag also lives there so a user who
 * said "Not now" doesn't see it again for 30 days.
 *
 * Runs once globally per render tree — mount in the root layout.
 */

import { useEffect, useState } from "react";
import { shouldShowInstallPrompt } from "@/lib/pwa/install-gate";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const SESSION_KEY = "haat:pwa:sessions";
const DISMISSED_KEY = "haat:pwa:dismissedAt";

export function PwaInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [show, setShow] = useState(false);

  // Register the SW + bump the session counter on mount.
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((err) => {
        // SW registration failures are non-fatal — the site
        // works without offline shell. Log for ops to spot.
        console.warn("[pwa] sw registration failed", err);
      });
    }
    try {
      const raw = window.localStorage.getItem(SESSION_KEY);
      const current = raw ? Number.parseInt(raw, 10) : 0;
      window.localStorage.setItem(SESSION_KEY, String(current + 1));
    } catch {
      // Private mode / storage disabled — install prompt stays off.
    }
  }, []);

  // Watch the install-prompt event. Decide whether to render based
  // on session count + dismissal flag.
  useEffect(() => {
    if (typeof window === "undefined") return;
    function onBeforeInstallPrompt(event: Event) {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      setDeferred(promptEvent);

      try {
        const sessionCount = Number.parseInt(window.localStorage.getItem(SESSION_KEY) ?? "0", 10);
        const raw = window.localStorage.getItem(DISMISSED_KEY);
        const dismissedAt = raw ? Number.parseInt(raw, 10) : null;
        if (shouldShowInstallPrompt({ sessionCount, dismissedAt })) setShow(true);
      } catch {
        // Storage unavailable — don't surface the prompt.
      }
    }

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
  }, []);

  function onDismiss() {
    setShow(false);
    try {
      window.localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {
      // Storage unavailable — accept the in-memory dismiss.
    }
  }

  async function onInstall() {
    if (!deferred) return;
    setShow(false);
    try {
      await deferred.prompt();
      await deferred.userChoice;
    } catch {
      // User dismissed via OS chrome — no further action.
    }
    setDeferred(null);
  }

  if (!show || !deferred) return null;

  return (
    <div
      role="dialog"
      aria-labelledby="pwa-prompt-title"
      className="bg-paper border-mist text-ink rounded-card fixed bottom-4 start-4 end-4 z-40 flex flex-col gap-3 border p-4 shadow-card md:start-auto md:end-4 md:max-w-sm"
    >
      <p id="pwa-prompt-title" className="font-serif text-h4">
        Keep haat one tap away
      </p>
      <p className="text-body-sm text-stone leading-relaxed">
        Install haat to your home screen. Same shop, faster open, works on a flaky connection.
      </p>
      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onDismiss}
          className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
        >
          Not now
        </button>
        <button
          type="button"
          onClick={onInstall}
          className="border-ink bg-ink text-paper hover:bg-ink/90 text-body-sm rounded-card border px-4 py-1.5 font-medium transition-colors"
        >
          Install
        </button>
      </div>
    </div>
  );
}
