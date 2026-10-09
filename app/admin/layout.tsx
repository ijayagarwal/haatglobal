import { ArrowSquareOut, MagnifyingGlass } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { AdminNav } from "@/components/admin/AdminNav";
import { Wordmark } from "@/components/brand/Wordmark";
import { loadAdminQueueCounts } from "@/lib/admin/nav-counts";
import { requireAdmin } from "@/lib/auth/session";

/**
 * Force every admin route off the prerender pass — Plan P6.C085
 * follow-up. Admin pages all hit the DB through the layout's
 * requireAdmin + each page's own queries; static export ran
 * those at build time and failed when the build environment
 * has no DB (Vercel preview deploys, fresh local builds).
 */
export const dynamic = "force-dynamic";

export const metadata = { robots: { index: false, follow: false } };

/**
 * /admin shell — ink top bar (search across orders, people and products),
 * grouped sidebar with live queue badges, and a wide content column for
 * tables. Every page re-checks requireAdmin itself; this layout's check is
 * the outer gate, not the only one (layouts don't re-run on client
 * navigation).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const counts = await loadAdminQueueCounts();

  return (
    <div className="bg-bone text-ink flex min-h-screen flex-col">
      <header className="bg-ink text-paper border-paper/10 sticky top-0 z-40 border-b">
        <div className="flex h-14 items-center gap-4 px-4 md:px-6">
          <Link href="/admin" className="flex shrink-0 items-center gap-3">
            <Wordmark variant="full" size={22} className="text-paper" />
            <span className="text-caption text-paper/70 hidden uppercase tracking-[2px] sm:inline">
              Admin
            </span>
          </Link>
          <form action="/admin/search" method="get" className="mx-auto w-full max-w-xl">
            <label className="bg-paper/10 focus-within:bg-paper/15 flex items-center gap-2 rounded-card px-3">
              <MagnifyingGlass size={16} className="text-paper/70 shrink-0" aria-hidden />
              <span className="sr-only">Search orders, people and products</span>
              <input
                type="search"
                name="q"
                placeholder="Search orders, emails, sellers, products…"
                className="text-paper placeholder:text-paper/50 h-9 w-full bg-transparent text-body-sm outline-none"
              />
            </label>
          </form>
          <Link
            href="/"
            target="_blank"
            className="text-paper/70 hover:text-paper hidden shrink-0 items-center gap-1 text-caption lg:inline-flex"
          >
            View site <ArrowSquareOut size={12} aria-hidden />
          </Link>
          <span className="text-caption text-paper/70 hidden max-w-[180px] shrink-0 truncate font-mono md:inline">
            {admin.name ?? admin.email ?? "Admin"}
          </span>
        </div>
      </header>

      <div className="flex flex-1 flex-col md:flex-row">
        <AdminNav counts={counts} />
        <main className="min-w-0 flex-1 px-4 py-8 md:px-8 md:py-10">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>

      <footer className="border-mist border-t">
        <div className="px-4 py-4 md:px-8">
          <p className="text-caption text-stone">
            Every action you take here is audit-logged with your id, the time, and what changed.
          </p>
        </div>
      </footer>
    </div>
  );
}
