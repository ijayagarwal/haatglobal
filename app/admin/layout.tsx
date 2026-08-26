import Link from "next/link";
import { Wordmark } from "@/components/brand/Wordmark";
import { requireAdmin } from "@/lib/auth/session";

/**
 * Force every admin route off the prerender pass — Plan P6.C085
 * follow-up. Admin pages all hit the DB through the layout's
 * requireAdmin + each page's own queries; static export ran
 * those at build time and failed when the build environment
 * has no DB (Vercel preview deploys, fresh local builds).
 */
export const dynamic = "force-dynamic";

/**
 * /admin shell — hard-gated to type=admin at the layout level.
 *
 * Ops/admin surface, visually distinct from buyer + seller. Ink top bar
 * mirrors the field-rep treatment so the "you're acting on behalf of the
 * platform" framing is consistent. Full ops queues + delegation + audit
 * tools land in Phase 6 (P6.C001-010); this layout just gates everything.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="bg-bone text-ink flex min-h-screen flex-col">
      <header className="bg-ink text-paper border-paper/10 border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4 md:px-8">
          <Link href="/admin" className="flex items-center gap-3">
            <Wordmark variant="full" size={24} className="text-paper" />
            <span className="text-caption text-paper/70 uppercase tracking-[2px]">Admin</span>
          </Link>
          <span className="text-caption text-paper/70 font-mono">
            {admin.name ?? admin.email ?? "Admin"}
          </span>
        </div>
        <nav className="mx-auto flex max-w-5xl flex-wrap gap-x-5 gap-y-2 px-6 pb-3 md:px-8">
          <Link
            href="/admin/listings/review"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Listings
          </Link>
          <Link
            href="/admin/gi-claims"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            GI claims
          </Link>
          <Link
            href="/admin/categories"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Categories
          </Link>
          <Link
            href="/admin/homepage"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Homepage
          </Link>
          <Link
            href="/admin/offers"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Offers
          </Link>
          <Link
            href="/admin/first-hundred"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            First Hundred
          </Link>
          <Link
            href="/admin/sellers"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Sellers
          </Link>
          <Link
            href="/admin/users"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Users
          </Link>
          <Link
            href="/admin/orders"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Orders
          </Link>
          <Link
            href="/admin/refunds"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Refunds
          </Link>
          <Link
            href="/admin/support"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Support
          </Link>
          <Link
            href="/admin/collections"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Collections
          </Link>
          <Link
            href="/admin/seller-stories"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Stories
          </Link>
          <Link
            href="/admin/tax"
            className="text-paper/70 hover:text-paper text-body-sm underline-offset-4 hover:underline"
          >
            Tax
          </Link>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10 md:px-8">{children}</main>

      <footer className="border-mist border-t">
        <div className="mx-auto max-w-5xl px-6 py-5 md:px-8">
          <p className="text-caption text-stone">
            Every action you take here is audit-logged with your id, IP, and the product you're
            reviewing.
          </p>
        </div>
      </footer>
    </div>
  );
}
