import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { getProfile } from "@/lib/auth/session";

export const metadata = { title: "Source from India — haat trade" };

/**
 * B2B landing — Plan P5.C018.
 *
 * Signed-in B2B buyer → /b2b/dashboard. Everyone else gets the
 * procurement pitch.
 */
export default async function B2BLandingPage() {
  const profile = await getProfile();
  if (profile?.type === "b2b_buyer") redirect("/b2b/dashboard");

  return (
    <main className="mx-auto max-w-[1080px] px-6 py-24 md:px-8">
      <p className="text-label text-indigo mb-4 uppercase">haat trade</p>
      <h1 className="font-serif text-h1 max-w-2xl">Source authentic Indian goods, at scale.</h1>
      <p className="text-body-lg text-stone mt-6 max-w-xl">
        Submit a request for quote, compare bids from audited trade-tier sellers, order a sample,
        then commit to bulk — all in one place.
      </p>
      <div className="mt-8 flex gap-3">
        <Button asChild variant="primary-indigo">
          <Link href="/b2b/rfq/new">Request a quote</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href="/business/register">Create a business account</Link>
        </Button>
      </div>
    </main>
  );
}
