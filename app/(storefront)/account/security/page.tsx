import { PasswordForm } from "@/components/buyer/account/PasswordForm";
import { SignOutEverywhereButton } from "@/components/buyer/account/SignOutEverywhereButton";
import { requireUser } from "@/lib/auth/session";

export const metadata = {
  title: "Security",
};

/**
 * /account/security — change password + sign out everywhere.
 *
 * Active-sessions list (one row per device) is intentionally not exposed
 * yet — Supabase's listSessionsByUser admin API needs the service-role
 * key on the server, and the dedicated UI sits in BACKLOG for the
 * Phase-6 security hardening pass. The "sign out everywhere" button
 * handles the only real use case in the meantime: a buyer who
 * suspects their account was used elsewhere can revoke every refresh
 * token in one click.
 */
export default async function SecurityPage() {
  const profile = await requireUser("/account/security");

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h2 className="font-serif text-h2 text-ink leading-tight">Security</h2>
        <p className="text-body text-stone mt-2 max-w-prose">
          Update your password. Sign out of every device you've used haat on.
        </p>
      </header>

      <section className="border-mist bg-paper rounded-card border p-6">
        <h3 className="font-serif text-h3 mb-1">Password</h3>
        <p className="text-body-sm text-stone mb-5">
          Updates the password tied to <span className="text-ink font-medium">{profile.email}</span>
          .
        </p>
        <PasswordForm />
      </section>

      <section className="border-mist bg-paper rounded-card border p-6">
        <h3 className="font-serif text-h3 mb-1">Active sessions</h3>
        <p className="text-body-sm text-stone mb-4">
          A per-device sessions list arrives with the Phase-6 security pass. Until then, signing out
          everywhere revokes every refresh token Supabase has issued for your account in one click.
        </p>
        <SignOutEverywhereButton />
      </section>

      <section className="border-mist bg-paper rounded-card border p-6">
        <h3 className="font-serif text-h3 mb-1">Your data</h3>
        <p className="text-body-sm text-stone mb-4">
          Download every record we hold about your account — profile, addresses, orders, wishlist,
          cart, refunds. JSON, sized for your accountant or your lawyer. (PSP card tokens stay in
          your bank's vault; we never had them to give.)
        </p>
        <a
          href="/api/v1/me/export"
          className="bg-ink text-paper hover:bg-ink/90 inline-flex items-center justify-center rounded-card px-5 py-2.5 text-body-sm font-medium transition-colors"
        >
          Download my data
        </a>
      </section>
    </div>
  );
}
