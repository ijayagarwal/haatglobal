import { and, count, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { requireFieldRep } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orderItems, products, sellers, users } from "@/lib/db/schema";
import { repSendResumeLink } from "@/lib/field-rep/actions";
import { classifyStage, nextStep, stageLabel, stageTone } from "@/lib/field-rep/pipeline";

type Params = Promise<{ sellerId: string }>;

export const metadata = { title: "Onboarding" };

/**
 * /field-rep/onboard/[sellerId] — Plan P6.C012.
 *
 * Per-seller view. Shows what the rep already captured, what the
 * next step is, and gives the rep two ways to move things along:
 *
 *   • "Continue this step" — for rep-actionable steps (business
 *     basics, listings) opens the rep-mode page directly.
 *   • "Email resume link" — for steps that need the seller's own
 *     device (Aadhaar OTP, bank penny-drop) sends a one-click
 *     resume email.
 *
 * Scope: 404 if the seller isn't owned by this rep.
 */
export default async function FieldRepSellerPage({ params }: { params: Params }) {
  const rep = await requireFieldRep();
  const { sellerId } = await params;

  const [row] = await db
    .select({
      seller: sellers,
      sellerEmail: users.email,
      sellerName: users.name,
      sellerPhone: users.phone,
    })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(sellers.id, sellerId), eq(sellers.onboardedByUserId, rep.id)))
    .limit(1);
  if (!row) notFound();

  const [{ n: productCount } = { n: 0 }] = await db
    .select({ n: count() })
    .from(products)
    .where(and(eq(products.sellerId, sellerId), eq(products.status, "published")));

  const [{ n: orderCount } = { n: 0 }] = await db
    .select({ n: sql<number>`COUNT(DISTINCT ${orderItems.orderId})` })
    .from(orderItems)
    .where(eq(orderItems.sellerId, sellerId));

  const { seller, sellerEmail, sellerName, sellerPhone } = row;
  const augmented = {
    ...seller,
    publishedProductCount: Number(productCount),
    orderCount: Number(orderCount),
  };
  const stage = classifyStage(augmented);
  const next = nextStep(augmented);

  const steps = [
    { label: "Account", done: true },
    { label: "Business", done: Boolean(seller.businessName && seller.pincode) },
    { label: "Identity", done: seller.aadhaarVerified || seller.panVerified },
    { label: "GST / IEC", done: seller.gstVerified || seller.iecVerified },
    { label: "Bank", done: Boolean(seller.bankAccountId) },
    { label: "Complete", done: Boolean(seller.onboardingCompletedAt) },
  ];

  const sellerNeedsOwnDevice =
    next.href === null
      ? false
      : next.href.includes("/identity") ||
        next.href.includes("/bank") ||
        next.href.includes("/gst");

  return (
    <div>
      <p className="text-label text-stone mb-2 uppercase tracking-[2px]">
        <Link href="/field-rep" className="underline-offset-4 hover:underline">
          ← Pipeline
        </Link>
      </p>

      <header className="mb-8 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="font-serif text-h1 mb-1">{sellerName ?? "(no name)"}</h1>
          <p className="text-body text-stone">
            {sellerEmail} ·{" "}
            <span className="font-mono">
              {sellerPhone
                ? `${"*".repeat(Math.max(0, sellerPhone.length - 4))}${sellerPhone.slice(-4)}`
                : "no phone"}
            </span>
          </p>
        </div>
        <Badge tone={stageTone(stage)}>{stageLabel(stage)}</Badge>
      </header>

      <div className="border-mist bg-paper mb-6 rounded-card border p-5">
        <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Next step</p>
        <p className="font-serif text-h3 mb-4">{next.label}</p>
        <div className="flex flex-wrap items-center gap-3">
          {next.href && (
            <Button asChild size="md">
              <Link href={next.href}>Continue this step</Link>
            </Button>
          )}
          {sellerNeedsOwnDevice && sellerEmail && (
            <form action={repSendResumeLink}>
              <input type="hidden" name="sellerId" value={seller.id} />
              <button
                type="submit"
                className="border-mist text-body-sm text-ink hover:border-ink rounded-card border bg-paper px-4 py-2 transition-colors"
              >
                Email resume link to {sellerEmail}
              </button>
            </form>
          )}
        </div>
        {sellerNeedsOwnDevice && (
          <p className="text-caption text-stone mt-3 max-w-prose">
            This step needs the seller's own device — Aadhaar OTP and bank penny-drop are
            server-enforced. The email sends a one-click link to {sellerEmail}.
          </p>
        )}
      </div>

      <div className="border-mist bg-paper rounded-card border p-5">
        <h2 className="text-label text-stone mb-4 uppercase tracking-[2px]">Signup status</h2>
        <ul className="flex flex-col gap-2">
          {steps.map((s) => (
            <li key={s.label} className="flex items-center justify-between">
              <span className="text-body text-ink">{s.label}</span>
              <Badge tone={s.done ? "sage" : "neutral"}>{s.done ? "Done" : "Pending"}</Badge>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
