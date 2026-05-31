import Link from "next/link";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { requireUser } from "@/lib/auth/session";

export const metadata = {
  title: "Your account",
};

/**
 * Minimal account landing — protected by requireUser (redirects anonymous
 * visitors to /login?next=/account). Expands into the full account area in
 * P3.C086-C090. For now it proves session read + sign-out end-to-end.
 */
export default async function AccountPage() {
  const profile = await requireUser("/account");

  return (
    <main className="bg-bone text-ink min-h-screen">
      <div className="mx-auto max-w-2xl px-6 py-16 md:px-8">
        <h1 className="font-serif text-h1 mb-2">
          {profile.name ? `Hello, ${profile.name.split(" ")[0]}.` : "Your account"}
        </h1>
        <p className="text-body text-stone mb-10">Signed in as {profile.email}.</p>

        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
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

        <nav className="mt-8 flex flex-wrap items-center gap-4 text-body-sm">
          <Link href="/account/orders" className="text-ink underline-offset-4 hover:underline">
            Your orders →
          </Link>
          <Link href="/account/wishlist" className="text-ink underline-offset-4 hover:underline">
            Your saved pieces →
          </Link>
        </nav>

        <div className="mt-8">
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
