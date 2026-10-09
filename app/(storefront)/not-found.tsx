import Link from "next/link";
import { Button } from "@/components/ui/Button";

/**
 * Storefront 404 — rendered inside the storefront layout, so the nav, the
 * search and the footer stay. A buyer following an old link to a piece
 * that sold through still has everywhere else to go.
 */
export default function StorefrontNotFound() {
  return (
    <section className="text-ink mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center px-6 py-16 text-center">
      <p className="text-label text-stone mb-3 uppercase tracking-[2px]">404</p>
      <h1 className="font-serif text-h2 mb-3">This page seems to have wandered off.</h1>
      <p className="text-body text-stone mb-8 max-w-sm">
        The piece may have found its home, or the link has changed. Let's get you back to something
        beautiful.
      </p>
      <form action="/search" method="get" className="mb-6 flex w-full max-w-sm gap-2">
        <label htmlFor="nf-q" className="sr-only">
          Search haat
        </label>
        <input
          id="nf-q"
          name="q"
          type="search"
          placeholder="Search for a craft, a region, a maker"
          className="border-mist bg-paper text-body-sm min-w-0 flex-1 rounded-xs border px-3 py-2"
        />
        <Button type="submit">Search</Button>
      </form>
      <div className="text-body-sm flex flex-wrap items-center justify-center gap-4">
        <Link href="/c" className="text-ink underline underline-offset-4">
          Browse categories
        </Link>
        <span className="text-stone/40" aria-hidden>
          ·
        </span>
        <Link href="/" className="text-stone hover:text-ink underline-offset-4 hover:underline">
          Back to haat
        </Link>
      </div>
    </section>
  );
}
