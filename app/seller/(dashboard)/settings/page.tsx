import { CaretRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { TierBadge } from "@/components/brand/TierBadge";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { requireSeller } from "@/lib/auth/session";
import { getSellerByUserId } from "@/lib/seller/onboarding";

export const metadata = { title: "Settings" };

/**
 * /seller/settings — the seller's account hub.
 *
 * Shop summary card on top, then a link list to every settings-adjacent
 * surface that doesn't earn a slot in the main nav: the public story
 * editor, the compliance checklist, contracts, and notifications. These
 * pages all exist — this hub is how a seller finds them without
 * memorising URLs.
 */
export default async function SellerSettingsPage() {
  const profile = await requireSeller("/seller/settings");
  const seller = await getSellerByUserId(profile.id);

  const links: Array<{ href: string; title: string; description: string }> = [
    {
      href: "/seller/settings/story",
      title: "Your public story",
      description: "Bio, craft, origin story, workshop photos — what buyers see on your page.",
    },
    {
      href: "/seller/compliance",
      title: "Compliance checklist",
      description:
        "IEC, GST, LUT, AD code, FEMA-ready bank — each step raises your listings' export readiness.",
    },
    ...(seller?.tier === "trade"
      ? [
          {
            href: "/seller/contracts",
            title: "Contracts",
            description: "Signed B2B contracts from accepted RFQ quotes.",
          },
        ]
      : []),
    {
      href: "/seller/notifications",
      title: "Notifications",
      description: "Orders, reviews, RFQ invites — everything that needs your eyes.",
    },
    {
      href: "/help",
      title: "Help centre",
      description: "Guides and answers, plus a direct line to a human.",
    },
  ];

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
        </CardBody>
      </Card>

      <ul className="border-mist bg-paper rounded-card mt-6 flex flex-col divide-y divide-[var(--color-mist)] border">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className="hover:bg-bone-d group flex items-center justify-between gap-4 px-5 py-4 transition-colors"
            >
              <span className="min-w-0">
                <span className="text-body text-ink block font-medium">{l.title}</span>
                <span className="text-body-sm text-stone mt-0.5 block leading-snug">
                  {l.description}
                </span>
              </span>
              <CaretRight
                size={16}
                className="text-stone group-hover:text-ink shrink-0"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-6">
        <SignOutButton />
      </div>
    </div>
  );
}
