import { Skeleton } from "@/components/ui/Skeleton";

/**
 * Shape-matched loading skeletons for route `loading.tsx` files — Design
 * System §12: skeleton bars only, no spinner, no "loading…" copy on screen
 * (screen readers get one quiet status). Each mirrors the layout it stands
 * in for, so the page doesn't jump when content lands.
 */

function Status() {
  return (
    <p role="status" className="sr-only">
      Loading
    </p>
  );
}

function CardGrid({ count, columns }: { count: number; columns: string }) {
  return (
    <div className={`grid gap-x-3 gap-y-5 sm:gap-x-6 sm:gap-y-6 ${columns}`}>
      {Array.from({ length: count }, (_, i) => `card-${i}`).map((k) => (
        <div key={k} className="flex flex-col gap-3">
          <Skeleton className="aspect-[4/5] w-full rounded-card" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

/** Editorial page: kicker, headline, standfirst, then a grid of pieces. */
export function PageSkeleton() {
  return (
    <div className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-14">
      <Status />
      <Skeleton className="mb-4 h-3 w-32" />
      <Skeleton className="mb-3 h-12 w-3/4 max-w-2xl" />
      <Skeleton className="mb-12 h-5 w-1/2 max-w-xl" />
      <CardGrid count={6} columns="grid-cols-2 lg:grid-cols-3" />
    </div>
  );
}

/** Category / search: header, filter sidebar, product grid. */
export function BrowseSkeleton() {
  return (
    <div className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-14">
      <Status />
      <Skeleton className="mb-3 h-3 w-24" />
      <Skeleton className="mb-3 h-12 w-2/3 max-w-xl" />
      <Skeleton className="mb-10 h-5 w-1/2 max-w-lg" />
      <div className="grid gap-6 md:grid-cols-[260px_minmax(0,1fr)] md:gap-10">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-11 w-full md:hidden" />
          <div className="hidden flex-col gap-3 md:flex">
            <Skeleton className="h-7 w-24" />
            {Array.from({ length: 7 }, (_, i) => `f-${i}`).map((k) => (
              <Skeleton key={k} className="h-4 w-full" />
            ))}
          </div>
        </div>
        <CardGrid count={6} columns="grid-cols-2 lg:grid-cols-3" />
      </div>
    </div>
  );
}

/** Product page: gallery beside the purchase column. */
export function ProductSkeleton() {
  return (
    <div className="mx-auto max-w-[1280px] px-6 py-8 md:px-8 md:py-12">
      <Status />
      <Skeleton className="mb-8 h-3 w-48" />
      <div className="grid gap-8 md:grid-cols-[58fr_42fr] md:gap-12">
        <Skeleton className="aspect-[4/5] w-full rounded-card" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="mt-4 h-8 w-32" />
          <Skeleton className="h-4 w-48" />
          <Skeleton className="mt-6 h-12 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    </div>
  );
}

/** Checkout: the form beside the order summary. */
export function CheckoutSkeleton() {
  return (
    <div className="mx-auto max-w-[1120px] px-6 py-10 md:px-8">
      <Status />
      <Skeleton className="mb-8 h-10 w-56" />
      <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-4">
          {Array.from({ length: 6 }, (_, i) => `in-${i}`).map((k) => (
            <Skeleton key={k} className="h-11 w-full" />
          ))}
        </div>
        <Skeleton className="h-80 w-full rounded-card" />
      </div>
    </div>
  );
}

/** Seller studio / admin: a heading, a row of stats, then a table. */
export function PanelSkeleton() {
  return (
    <div>
      <Status />
      <Skeleton className="mb-2 h-9 w-64" />
      <Skeleton className="mb-8 h-4 w-96 max-w-full" />
      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => `s-${i}`).map((k) => (
          <Skeleton key={k} className="h-20 w-full rounded-card" />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 8 }, (_, i) => `r-${i}`).map((k) => (
          <Skeleton key={k} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}
