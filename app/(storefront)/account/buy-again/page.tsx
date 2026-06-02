import Link from "next/link";
import { requireUser } from "@/lib/auth/session";

export const metadata = {
  title: "Buy it again",
};

/**
 * /account/buy-again — Plan P5.C064 stub.
 *
 * Deferred per Build Spec §6.1: needs 60 days of order data
 * before the suggestions stop looking thin. Until then, this
 * page sits as an empty placeholder so the IA exists + the path
 * resolves cleanly.
 */
export default async function BuyAgainPage() {
  await requireUser("/account/buy-again");

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h2 className="font-serif text-h2 text-ink leading-tight">Buy it again</h2>
        <p className="text-body text-stone mt-2 max-w-prose">
          Repeat-purchase suggestions land here once you've ordered a few times — the algorithm
          needs about 60 days of order history before it's useful.
        </p>
      </header>

      <section className="border-mist bg-paper rounded-card border p-8">
        <p className="font-serif text-h4">Nothing to repeat yet.</p>
        <p className="text-body-sm text-stone mt-2">
          Your saved products are in your{" "}
          <Link href="/account/wishlist" className="text-ink underline-offset-4 hover:underline">
            wishlist
          </Link>
          ; the things you've opened recently sit on the haat home as "Continue browsing".
        </p>
      </section>
    </div>
  );
}
