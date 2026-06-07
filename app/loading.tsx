import { Skeleton } from "@/components/ui/Skeleton";

/**
 * Top-level loading shell — Plan P6.C082.
 *
 * Renders during the first paint while a Server Component is
 * still resolving. Editorial restraint: skeleton bars only, no
 * spinner, no "loading…" copy. Respects `prefers-reduced-motion`
 * via the Skeleton primitive.
 *
 * Most surfaces define their own loading.tsx with shape-matched
 * skeletons; this one is the catch-all for surfaces that don't.
 */
export default function GlobalLoading() {
  return (
    <main className="bg-bone mx-auto min-h-screen max-w-[1280px] px-6 py-12 md:px-8 md:py-16">
      <Skeleton className="mb-6 h-3 w-32" />
      <Skeleton className="mb-3 h-12 w-3/4" />
      <Skeleton className="mb-12 h-5 w-1/2" />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton, identity is the slot
          <div key={i} className="flex flex-col gap-3">
            <Skeleton className="aspect-[4/5] w-full rounded-card" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
    </main>
  );
}
