import { eq } from "drizzle-orm";
import Link from "next/link";
import { GstForm } from "@/components/seller/GstForm";
import { IecForm } from "@/components/seller/IecForm";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellers } from "@/lib/db/schema";
import { buildComplianceSnapshot, type ComplianceItem } from "@/lib/seller/compliance";
import { ComplianceItemForm } from "./ComplianceItemForm";

export const metadata = { title: "Compliance" };

/**
 * /seller/compliance — Plan P5.C076-079.
 *
 * Five-item checklist (IEC, GST, LUT, AD Code, FEMA-ready bank)
 * + per-item guide + a progress strip at the top that maps each
 * step to the ERS multiplier the seller gets in return.
 *
 * IEC + GST are externally verified at signup — those rows show
 * a "Verified at signup" label instead of a checkbox. The other
 * three are self-attestation; the wizard's only job is to nudge
 * sellers through them so their listings ship at full ERS.
 */
export default async function SellerCompliancePage() {
  const profile = await requireSeller("/seller/compliance");
  const [seller] = await db.select().from(sellers).where(eq(sellers.userId, profile.id)).limit(1);
  if (!seller) {
    return (
      <div>
        <h1 className="font-serif text-h1 mb-6">Compliance</h1>
        <Card>
          <EmptyState
            title="Finish your signup first."
            description="The compliance wizard lights up after you complete the seller signup flow."
          />
        </Card>
      </div>
    );
  }

  const snapshot = buildComplianceSnapshot(seller);
  const factorPct = Math.round(snapshot.factor * 100);

  return (
    <div>
      <header className="mb-8">
        <h1 className="font-serif text-h1 mb-2">Compliance</h1>
        <p className="text-body text-stone max-w-prose">
          A short checklist that maps to your export readiness. We don't file anything for you —
          every step is something you confirm with your bank or DGFT. Hitting all five caps your
          listings at 100% ERS; missing items pull them down a notch.
        </p>
      </header>

      <Card className="mb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="text-label text-stone uppercase tracking-[1.5px]">Progress</p>
            <p className="font-serif text-h2 mt-1">
              {snapshot.metCount}
              <span className="text-stone"> / {snapshot.totalCount}</span>
            </p>
          </div>
          <div className="text-end">
            <p className="text-label text-stone uppercase tracking-[1.5px]">ERS multiplier</p>
            <p className="font-serif text-h2 mt-1">×{snapshot.factor.toFixed(2)}</p>
            <p className="text-caption text-stone">
              {snapshot.fullyCompliant
                ? "Listings show full ERS."
                : `Listings cap at ${factorPct}% of computed ERS.`}
            </p>
          </div>
        </div>
        <div className="bg-mist mt-4 h-1 overflow-hidden rounded-full">
          <div
            className="bg-sage h-full transition-all"
            style={{ width: `${(snapshot.metCount / snapshot.totalCount) * 100}%` }}
            aria-hidden
          />
        </div>
      </Card>

      <ul className="flex flex-col gap-4">
        {snapshot.items.map((item) => (
          <li key={item.key}>
            <Row
              item={item}
              adCodeCurrent={seller.adCode}
              gstNumber={seller.gstNumber}
              gstVerified={seller.gstVerified}
              iecCode={seller.iecCode}
              iecVerified={seller.iecVerified}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Row({
  item,
  adCodeCurrent,
  gstNumber,
  gstVerified,
  iecCode,
  iecVerified,
}: {
  item: ComplianceItem;
  adCodeCurrent: string | null;
  gstNumber: string | null;
  gstVerified: boolean;
  iecCode: string | null;
  iecVerified: boolean;
}) {
  return (
    <Card>
      <header className="mb-2 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-serif text-h4">
          {item.met && <span className="text-sage me-2">✓</span>}
          {item.label}
        </h2>
        {item.externallyVerified ? (
          <span className="text-caption text-stone">Verified at signup</span>
        ) : null}
      </header>
      <p className="text-body-sm text-stone">{item.description}</p>

      {item.guideUrl && (
        <p className="mt-3">
          <Link
            href={item.guideUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-body-sm text-indigo underline-offset-4 hover:underline"
          >
            Open the portal →
          </Link>
        </p>
      )}

      {!item.externallyVerified && (
        <div className="border-mist mt-4 border-t pt-4">
          <ComplianceItemForm item={item} adCodeCurrent={adCodeCurrent} />
        </div>
      )}

      {/* GST and IEC are verified against a government registry rather than
          self-attested, so they get the real verification form rather than a
          checkbox. This used to be a link back into seller signup, which
          bounced any onboarded seller straight to their dashboard — the
          signup step redirects once onboarding is complete. A seller who
          skipped GST at signup had no route back to it at all, despite the
          signup copy promising they could "always add them later". */}
      {item.externallyVerified && !item.met && (
        <div className="border-mist mt-4 border-t pt-4">
          {item.key === "gst" && <GstForm alreadyVerified={gstVerified} existingGst={gstNumber} />}
          {item.key === "iec" && <IecForm alreadyVerified={iecVerified} existingIec={iecCode} />}
        </div>
      )}
    </Card>
  );
}
