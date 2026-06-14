"use client";

/**
 * <GoogleAnalytics /> — GA4 loader + SPA page-view tracking.
 *
 * Two scripts (afterInteractive so they never block first paint): the
 * gtag.js loader and the init that configures the measurement id with
 * send_page_view:false — we send page_views ourselves so client-side
 * route changes (App Router navigations, which don't reload the page)
 * are counted exactly once each, including the first load.
 *
 * Rendered by the root layout only when a measurement id is set, so a
 * dev / un-configured environment ships zero analytics.
 */

import { usePathname, useSearchParams } from "next/navigation";
import Script from "next/script";
import { Suspense, useEffect } from "react";

export function GoogleAnalytics({ gaId }: { gaId: string }) {
  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
        strategy="afterInteractive"
      />
      <Script id="ga-init" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${gaId}', { send_page_view: false });`}
      </Script>
      {/* useSearchParams must sit under Suspense in the App Router. */}
      <Suspense fallback={null}>
        <PageViews gaId={gaId} />
      </Suspense>
    </>
  );
}

function PageViews({ gaId }: { gaId: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (typeof window.gtag !== "function") return;
    const query = searchParams?.toString();
    const path = query ? `${pathname}?${query}` : pathname;
    window.gtag("event", "page_view", {
      page_path: path,
      page_location: window.location.href,
      page_title: document.title,
      send_to: gaId,
    });
  }, [pathname, searchParams, gaId]);

  return null;
}
