import Link from "next/link";
import { Wordmark } from "@/components/brand/Wordmark";
import { Button } from "@/components/ui/Button";

/**
 * 404 — Design System §12 voice: "This page seems to have wandered off."
 */
export default function NotFound() {
  return (
    <main className="bg-bone text-ink flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <Link href="/" aria-label="haat home" className="mb-8">
        <Wordmark variant="full" size={40} />
      </Link>
      <p className="text-label text-stone mb-3 uppercase">404</p>
      <h1 className="font-serif text-h2 mb-3">This page seems to have wandered off.</h1>
      <p className="text-body text-stone mb-8 max-w-sm">
        Let's get you back to something beautiful.
      </p>
      <Button asChild>
        <Link href="/">Back to haat</Link>
      </Button>
    </main>
  );
}
