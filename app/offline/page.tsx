import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/brand/Wordmark";
import { Button } from "@/components/ui/Button";

export const metadata: Metadata = {
  title: "You're offline",
  description:
    "haat needs an internet connection to show you the latest stories from the makers. Reconnect and try again.",
  robots: { index: false, follow: false },
};

/**
 * /offline — Plan P6.C038.
 *
 * Pre-cached by the service worker on install. When a navigation
 * fails because the network is gone, the SW serves this page in
 * place of the browser's default chrome error. Brand-voice copy,
 * a quiet retry CTA, no fake "loading" affordance.
 */
export default function OfflinePage() {
  return (
    <main className="bg-bone text-ink flex min-h-screen flex-col items-center justify-center px-6 py-16 md:px-8">
      <div className="max-w-prose text-center">
        <Wordmark variant="full" size={32} className="mb-12 inline-block text-ink" />
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Offline</p>
        <h1 className="font-serif text-h1 text-ink mb-4 leading-tight">
          The haat is waiting for you to reconnect.
        </h1>
        <p className="text-body text-stone mb-8 leading-relaxed">
          We need an internet connection to show you the latest pieces. Your saved cart and wishlist
          are intact — try again once you're back online.
        </p>
        <Button asChild size="lg">
          <Link href="/">Retry</Link>
        </Button>
      </div>
    </main>
  );
}
