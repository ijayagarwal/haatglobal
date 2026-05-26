import { SignOutButton } from "@/components/auth/SignOutButton";
import { TierBadge } from "@/components/brand/TierBadge";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { requireSeller } from "@/lib/auth/session";
import { getSellerByUserId } from "@/lib/seller/onboarding";

export const metadata = { title: "Settings" };

export default async function SellerSettingsPage() {
  const profile = await requireSeller("/seller/settings");
  const seller = await getSellerByUserId(profile.id);

  return (
    <div>
      <h1 className="font-serif text-h1 mb-6">Settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Your shop</CardTitle>
        </CardHeader>
        <CardBody>
          <dl className="text-body-sm flex flex-col gap-3">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-stone">Business name</dt>
              <dd>{seller?.businessName ?? "Not set yet"}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-stone">Tier</dt>
              <dd className="flex items-center gap-2">
                {seller?.tier === "new" ? "New" : null}
                <TierBadge tier={seller?.tier ?? "new"} />
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-stone">Email</dt>
              <dd>{profile.email ?? "—"}</dd>
            </div>
          </dl>
          <p className="text-caption text-stone mt-6">
            Full profile, story, bank, and compliance editing arrive in Phase 2.
          </p>
        </CardBody>
      </Card>
      <div className="mt-6">
        <SignOutButton />
      </div>
    </div>
  );
}
