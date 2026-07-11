"use client";

/**
 * <RouteProgress /> — a slim top progress bar that gives instant feedback
 * the moment a buyer clicks anything that navigates.
 *
 * The problem it solves: App Router navigations to a server-rendered page
 * have no built-in indicator, so a buyer who taps a product card sees
 * nothing happen for a beat and assumes the site is frozen (and taps
 * again). This bar starts on the click and completes when the new route
 * commits.
 *
 * How it works, dependency-free:
 *   • start — a capture-phase click listener catches same-origin <a>/Link
 *     clicks (skipping new-tab, modifier, hash, download, external) and
 *     starts a trickling bar immediately.
 *   • finish — when the pathname or query actually changes, the navigation
 *     has landed, so we run the bar to 100% and fade it out.
 *   • safety — a max-duration timeout finishes a stuck bar (e.g. a click
 *     that resolves without a route change).
 *
 * Server-action form submits (e.g. the seller's "Open the manual editor",
 * which creates a draft then redirects) aren't anchor clicks, so they
 * opt in explicitly by dispatching the `haat:navstart` event via
 * signalNavStart() (lib/nav/progress.ts) — the bar then finishes on the
 * redirect's route change like any other navigation.
 */

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { NAV_START_EVENT } from "@/lib/nav/progress";

const TRICKLE: Array<[pct: number, delayMs: number]> = [
  [8, 0],
  [30, 150],
  [55, 450],
  [75, 900],
  [88, 1600],
];
const SAFETY_MS = 10_000;

function RouteProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [progress, setProgress] = useState(0);
  const [active, setActive] = useState(false);
  const [fading, setFading] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const running = useRef(false);

  function clearTimers() {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  }

  function start() {
    if (running.current) return;
    running.current = true;
    setFading(false);
    setActive(true);
    setProgress(0);
    for (const [pct, delay] of TRICKLE) {
      timers.current.push(setTimeout(() => setProgress((cur) => Math.max(cur, pct)), delay));
    }
    timers.current.push(setTimeout(() => finish(), SAFETY_MS));
  }

  function finish() {
    if (!running.current) return;
    running.current = false;
    clearTimers();
    setProgress(100);
    timers.current.push(setTimeout(() => setFading(true), 180));
    timers.current.push(
      setTimeout(() => {
        setActive(false);
        setFading(false);
        setProgress(0);
      }, 450),
    );
  }

  // Finish whenever the route (path or query) changes — that's the signal
  // the navigation we started actually landed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: finish on route change
  useEffect(() => {
    finish();
  }, [pathname, searchParams]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest?.("a");
      if (!anchor) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      try {
        const url = new URL(href, window.location.href);
        if (url.origin !== window.location.origin) return;
        // No-op navigation (same URL) — don't flash the bar.
        if (url.pathname === window.location.pathname && url.search === window.location.search) {
          return;
        }
        start();
      } catch {
        // Malformed href — ignore.
      }
    }
    // Server-action navigations opt in explicitly (they aren't anchor clicks).
    function onNavStart() {
      start();
    }
    document.addEventListener("click", onClick, { capture: true });
    window.addEventListener(NAV_START_EVENT, onNavStart);
    return () => {
      document.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener(NAV_START_EVENT, onNavStart);
      clearTimers();
    };
  }, []);

  if (!active) return null;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[200] h-[3px]">
      <div
        className="bg-madder h-full origin-left rounded-e-full shadow-[0_0_8px_rgba(139,74,60,0.55)] transition-[width,opacity] duration-200 ease-out"
        style={{ width: `${progress}%`, opacity: fading ? 0 : 1 }}
      />
    </div>
  );
}

export function RouteProgress() {
  // useSearchParams needs a Suspense boundary; isolate it here so the bar
  // never forces the rest of the tree out of static rendering.
  return (
    <Suspense fallback={null}>
      <RouteProgressInner />
    </Suspense>
  );
}
