import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { categories, rfqContracts, rfqs, sellers } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { signContractUrl } from "@/lib/rfq/contract-store";

export const metadata = {
  title: "Contract",
  robots: { index: false, follow: false },
};

/**
 * /b2b/rfq/[rfqId]/contract — Plan P5.C042.
 *
 * Buyer's read view of the accepted contract. Renders the
 * snapshotted terms + the typed buyer signature; if the PDF has
 * been rendered, surfaces a 5-minute signed download link.
 */
export default async function BuyerContractPage({
  params,
}: {
  params: Promise<{ rfqId: string }>;
}) {
  const { rfqId } = await params;
  const profile = await requireB2BBuyer(`/b2b/rfq/${rfqId}/contract`);

  const [rfq] = await db
    .select()
    .from(rfqs)
    .where(and(eq(rfqs.id, rfqId), eq(rfqs.userId, profile.id)))
    .limit(1);
  if (!rfq) notFound();

  const [contract] = await db
    .select()
    .from(rfqContracts)
    .where(eq(rfqContracts.rfqId, rfqId))
    .limit(1);
  if (!contract) notFound();

  const [seller] = await db
    .select({
      businessName: sellers.businessName,
      city: sellers.city,
      state: sellers.state,
    })
    .from(sellers)
    .where(eq(sellers.id, contract.sellerId))
    .limit(1);

  const [category] = await db
    .select({ nameEn: categories.nameEn })
    .from(categories)
    .where(eq(categories.slug, rfq.categorySlug))
    .limit(1);

  const pdfUrl = contract.pdfStoragePath ? await signContractUrl(contract.pdfStoragePath) : null;

  return (
    <main className="mx-auto max-w-[840px] px-6 py-10 md:px-8 md:py-14">
      <Link
        href={`/b2b/rfq/${rfqId}/quotes`}
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to quotes
      </Link>

      <header className="mb-8">
        <p className="text-label text-sage mb-2 uppercase tracking-[2px]">Contract</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          {category?.nameEn ?? rfq.categorySlug}
        </h1>
        <p className="text-body text-stone mt-2">
          Signed {formatDate(contract.buyerSignatureAt)} between you and{" "}
          {seller?.businessName ?? "the seller"}.
        </p>
      </header>

      <Card>
        <div className="grid grid-cols-2 gap-y-3 text-body-sm">
          <Row label="Quantity" value={`${contract.quantity.toLocaleString("en-US")} units`} />
          <Row label="Unit price" value={`$${(contract.unitPriceUsdMinor / 100).toFixed(2)}`} />
          <Row label="Total" value={`$${(contract.totalUsdMinor / 100).toFixed(2)}`} />
          <Row label="Lead time" value={`${contract.leadTimeDays} days`} />
          <Row label="Destination" value={rfq.destinationCountry} />
          <Row
            label="Payment terms"
            value={
              contract.paymentTerms.length > 0 ? contract.paymentTerms.join(" · ") : "As agreed"
            }
          />
        </div>

        <div className="border-mist mt-6 border-t pt-6">
          <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Buyer e-signature</p>
          <p className="font-serif text-h4 italic">{contract.buyerSignatureName}</p>
          <p className="text-caption text-stone mt-1">
            Signed {formatDate(contract.buyerSignatureAt)}
            {contract.buyerSignatureIp && ` · IP ${contract.buyerSignatureIp}`}
          </p>
        </div>

        <div className="border-mist mt-4 border-t pt-6">
          <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
            Seller e-signature
          </p>
          {contract.sellerSignatureName ? (
            <>
              <p className="font-serif text-h4 italic">{contract.sellerSignatureName}</p>
              {contract.sellerSignatureAt && (
                <p className="text-caption text-stone mt-1">
                  Signed {formatDate(contract.sellerSignatureAt)}
                </p>
              )}
            </>
          ) : (
            <p className="text-body-sm text-stone italic">
              Awaiting seller acknowledgement on their dashboard.
            </p>
          )}
        </div>

        {pdfUrl && (
          <div className="border-mist mt-6 flex flex-wrap gap-3 border-t pt-6">
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-ink text-paper text-body-sm hover:bg-ink/90 inline-flex items-center justify-center rounded-card px-4 py-2 font-medium transition-colors"
            >
              Download contract PDF
            </a>
            <p className="text-caption text-stone self-center">
              Signed link is valid for 5 minutes.
            </p>
          </div>
        )}
        {!pdfUrl && (
          <p className="text-caption text-stone mt-4">
            PDF is being prepared. Refresh in a moment to download.
          </p>
        )}
      </Card>
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-label text-stone uppercase tracking-[1.5px]">{label}</dt>
      <dd className="text-body text-ink mt-0.5 font-medium">{value}</dd>
    </div>
  );
}
