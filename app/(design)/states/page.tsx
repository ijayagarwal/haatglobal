/**
 * /states — empty / loading / error state showcase (Design System §12).
 * Internal reference + checkpoint verification for P1.C066-070.
 */

import { MagnifyingGlass } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { RangoliLoader } from "@/components/brand/RangoliLoader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton, SkeletonText } from "@/components/ui/Skeleton";

export const metadata = { title: "States", robots: { index: false, follow: false } };

export default function StatesPage() {
  return (
    <main className="bg-bone text-ink min-h-screen">
      <div className="mx-auto max-w-[1080px] px-6 py-24 md:px-16">
        <header className="border-mist mb-16 border-b pb-12">
          <p className="font-serif text-h3 mb-4">
            <span className="text-madder">haat</span> / states
          </p>
          <h1 className="font-serif text-h1">The quiet moments.</h1>
          <p className="text-body-lg text-stone mt-6 max-w-prose">
            Empty, loading, and error states — Design System §12. Where the brand voice shows up
            most.
          </p>
        </header>

        <section className="mb-16">
          <h2 className="font-serif text-h2 mb-6">Empty states</h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card>
              <EmptyState
                icon={<MagnifyingGlass size={32} />}
                title="This corner of the haat is quiet today."
                description="Try a broader term, or explore our latest Collections."
                action={
                  <Button asChild variant="secondary">
                    <Link href="/collections">Browse collections</Link>
                  </Button>
                }
              />
            </Card>
            <Card>
              <EmptyState
                title="Your cart is waiting to be filled."
                description="Some places to begin: Handwoven Textiles · GI Treasures · This Week's Stories."
              />
            </Card>
          </div>
        </section>

        <section className="mb-16">
          <h2 className="font-serif text-h2 mb-6">Loading — skeletons</h2>
          <Card>
            <div className="flex gap-4">
              <Skeleton className="h-24 w-20 shrink-0" />
              <div className="flex-1">
                <Skeleton className="mb-3 h-5 w-1/2" />
                <SkeletonText lines={3} />
              </div>
            </div>
          </Card>
        </section>

        <section className="mb-16">
          <h2 className="font-serif text-h2 mb-6">Loading — AI generation</h2>
          <Card>
            <RangoliLoader message="Writing your listing…" />
          </Card>
        </section>

        <section>
          <h2 className="font-serif text-h2 mb-6">Error & 404</h2>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="secondary">
              <Link href="/this-route-does-not-exist">Trigger 404</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/states/boom">Trigger error boundary</Link>
            </Button>
          </div>
        </section>
      </div>
    </main>
  );
}
