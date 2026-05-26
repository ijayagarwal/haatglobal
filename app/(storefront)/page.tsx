import Link from "next/link";
import { Button } from "@/components/ui/Button";

/**
 * Buyer home — placeholder. The full editorial homepage (hero collection,
 * category portals, artisan strip, GI Treasures, Just landed) lands in
 * P1.C071-C075 / Design System §09 B-01.
 */
export default function HomePage() {
  return (
    <main className="mx-auto flex max-w-[1080px] flex-col items-start px-6 py-24 md:px-8">
      <p className="text-label text-stone mb-4 uppercase">India's marketplace, to the world</p>
      <h1 className="font-serif text-hero max-w-3xl leading-[0.95] tracking-[-3px]">
        Stories woven by hand.
      </h1>
      <p className="text-body-lg text-stone mt-6 max-w-xl">
        Authentic, made-in-India products — one honest price, shipped worldwide. Every seller
        verified, every story real.
      </p>
      <div className="mt-8 flex gap-3">
        <Button asChild>
          <Link href="/c">Explore the marketplace</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href="/sell">Sell on haat</Link>
        </Button>
      </div>
    </main>
  );
}
