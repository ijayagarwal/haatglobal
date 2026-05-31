import Link from "next/link";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { requireUser } from "@/lib/auth/session";

export const metadata = {
  title: "Your account",
};

/**
 * Account landing — the "you are here" + at-a-glance card. Layout
 * (greeting + sidebar) lives in app/(storefront)/account/layout.tsx;
 * this page focuses on the profile summary + quick links to the
 * sub-sections.
 */
export default async function AccountPage() {
  const profile = await requireUser("/account");

  return (
    <div className="flex flex-col gap-8">
      <p className="text-body text-stone">Signed in as {profile.email}.</p>

      <Card>
        <CardHeader>
          <CardTitle>At a glance</CardTitle>
        </CardHeader>
        <CardBody>
          <dl className="text-body-sm flex flex-col gap-3">
            <div className="flex justify-between gap-4">
              <dt className="text-stone">Name</dt>
              <dd>{profile.name ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-stone">Email</dt>
              <dd>{profile.email ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-stone">Account type</dt>
              <dd className="capitalize">{profile.type.replace("_", " ")}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-stone">Member since</dt>
              <dd>
                {new Date(profile.createdAt).toLocaleDateString("en-US", { dateStyle: "medium" })}
              </dd>
            </div>
          </dl>
        </CardBody>
      </Card>

      <nav className="flex flex-wrap items-center gap-4 text-body-sm">
        <Link href="/account/orders" className="text-ink underline-offset-4 hover:underline">
          Your orders →
        </Link>
        <Link href="/account/wishlist" className="text-ink underline-offset-4 hover:underline">
          Your saved pieces →
        </Link>
        <Link href="/account/addresses" className="text-ink underline-offset-4 hover:underline">
          Address book →
        </Link>
        <Link href="/account/settings" className="text-ink underline-offset-4 hover:underline">
          Settings →
        </Link>
      </nav>

      <SignOutButton />
    </div>
  );
}
