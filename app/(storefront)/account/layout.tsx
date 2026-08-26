import type { Metadata } from "next";
import { AccountNav } from "@/components/buyer/account/AccountNav";
import { requireUser } from "@/lib/auth/session";

/**
 * Every page under /account is per-buyer and behind auth. The root layout
 * declares index:true for the site, which children inherit — so without this
 * the whole account subtree advertises itself as indexable. Layout metadata
 * is inherited by every page beneath it, which is why this belongs here
 * rather than repeated on a dozen pages where one would eventually be missed.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/**
 * /account/* shared layout — Build Spec §6 / Design System §07.
 *
 * Auth-gated at the layout (redirect to /login?next=/account) so every
 * nested route inherits the guard without re-asking. Greeting strip + the
 * nav rail sit here; per-page header + body live in `children`.
 *
 * `<AccountNav />` is a client component because the active-state
 * highlight needs `usePathname()`. Everything else stays server-rendered.
 */
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireUser("/account");
  const firstName = profile.name?.split(/\s+/)[0] ?? null;

  return (
    <div className="mx-auto max-w-[1080px] px-6 py-10 md:px-8 md:py-14">
      <header className="mb-8">
        <p className="text-label text-stone mb-2 uppercase tracking-[2px]">Your account</p>
        <h1 className="font-serif text-h1 text-ink leading-tight">
          {firstName ? `Hello, ${firstName}.` : "Hello."}
        </h1>
      </header>

      <div className="md:grid md:grid-cols-[200px_minmax(0,1fr)] md:gap-10">
        <AccountNav />
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
