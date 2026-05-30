import { eq } from "drizzle-orm";
import Link from "next/link";
import { IdentityMethodTabs } from "@/components/seller/IdentityMethodTabs";
import { IdentityVerifiedCard } from "@/components/seller/IdentityVerifiedCard";
import { Button } from "@/components/ui/Button";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers, users } from "@/lib/db/schema";
import { ensureSellerSetup } from "@/lib/seller/onboarding";

export const metadata = { title: "Verify your identity" };

type SearchParams = Promise<{ method?: string }>;

export default async function IdentityStepPage({ searchParams }: { searchParams: SearchParams }) {
  const profile = await requireUser("/seller/signup/identity");
  await ensureSellerSetup(profile.id);

  const sp = await searchParams;
  const method = sp.method === "pan" ? "pan" : "aadhaar";

  const [seller, userRow] = await Promise.all([
    db.select().from(sellers).where(eq(sellers.userId, profile.id)).limit(1),
    db
      .select({ phone: users.phone, name: users.name })
      .from(users)
      .where(eq(users.id, profile.id))
      .limit(1),
  ]);
  const current = seller[0];
  const alreadyVerified = current?.aadhaarVerified || current?.panVerified;

  if (alreadyVerified) {
    return (
      <div>
        <h1 className="font-serif text-h1 mb-2">Identity verified.</h1>
        <p className="text-body text-stone mb-8">
          {current.aadhaarVerified
            ? "Your Aadhaar is on file. You can move on whenever you're ready."
            : "Your PAN is on file. You can move on whenever you're ready."}
        </p>
        <IdentityVerifiedCard
          via={current.aadhaarVerified ? "aadhaar" : "pan"}
          masked={
            current.aadhaarVerified
              ? "XXXX-XXXX-****"
              : current.panNumber
                ? `${current.panNumber.slice(0, 5)}****${current.panNumber.slice(-1)}`
                : "Verified"
          }
        />
        <div className="mt-8 flex items-center gap-4">
          <Button asChild size="lg">
            <Link href="/seller/signup/gst">Continue to GST / IEC</Link>
          </Button>
          <Link
            href="/seller/signup/business"
            className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
          >
            Back
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-serif text-h1 mb-2">Verify your identity</h1>
      <p className="text-body text-stone mb-8">
        Either path works. Aadhaar OTP is the quickest — sixty seconds to a verified shop.
      </p>

      <IdentityMethodTabs
        active={method}
        sellerPhone={userRow[0]?.phone ?? null}
        sellerName={userRow[0]?.name ?? current?.businessName ?? null}
      />
    </div>
  );
}
