import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import {
  approveSeller,
  clearSellerReviewNote,
  clearTierOverride,
  overrideSellerTier,
  revokeSellerApproval,
  sendSellerReviewNote,
  suspendSeller,
  unsuspendSeller,
} from "@/lib/admin/seller-actions";
import { requireAdmin } from "@/lib/auth/session";
import { decryptField } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { bankAccounts, sellers, users } from "@/lib/db/schema";
import { formatDate, formatNumber } from "@/lib/i18n/format";
import { listKycDocuments } from "@/lib/storage/kyc";

export const metadata = {
  title: "Seller — Admin",
  robots: { index: false, follow: false },
};

type Params = Promise<{ sellerId: string }>;

/**
 * /admin/sellers/[sellerId] — Plan P6.C003.
 *
 * Full seller record + the two admin levers: tier override (pin to
 * an explicit tier, automatic evaluator skips) and suspend / unsuspend
 * (block new orders + hide listings). Both actions require a reason
 * + audit-log via recordSellerEvent.
 */
export default async function AdminSellerDetailPage({ params }: { params: Params }) {
  // Page-level check: layouts don't re-run on client navigation, so the
  // layout's requireAdmin alone doesn't guard this page's data.
  await requireAdmin("/admin/sellers");
  const { sellerId } = await params;

  const [row] = await db
    .select({
      seller: sellers,
      ownerName: users.name,
      ownerEmail: users.email,
      ownerPhone: users.phone,
    })
    .from(sellers)
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(eq(sellers.id, sellerId))
    .limit(1);
  if (!row) notFound();

  const { seller } = row;

  // Verification inputs — what the admin needs to cross-check the seller.
  const [bank] = seller.bankAccountId
    ? await db.select().from(bankAccounts).where(eq(bankAccounts.id, seller.bankAccountId)).limit(1)
    : [];
  // Full account number — decrypted for manual payouts (this page is
  // admin-only). Falls back to the masked last-4 if decryption fails.
  let accountNumberPlain: string | null = null;
  if (bank?.accountNumberEncrypted) {
    try {
      accountNumberPlain = decryptField(bank.accountNumberEncrypted);
    } catch {
      accountNumberPlain = null;
    }
  }
  let panPlain: string | null = null;
  if (seller.panNumber) {
    try {
      panPlain = decryptField(seller.panNumber);
    } catch {
      panPlain = null;
    }
  }
  const kycDocs = await listKycDocuments(seller.userId);

  return (
    <div>
      <Link
        href="/admin/sellers"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← All sellers
      </Link>

      <header className="mb-6">
        <p className="text-label text-stone uppercase tracking-[2px]">Seller</p>
        <h1 className="font-serif text-h1 mt-1">{seller.businessName ?? "Unnamed shop"}</h1>
        <p className="text-body text-stone mt-2">
          Owned by {row.ownerName ?? row.ownerEmail ?? "—"}
          {row.ownerEmail && row.ownerName && (
            <span className="text-stone/70 ms-2 font-mono">{row.ownerEmail}</span>
          )}
          {row.ownerPhone && (
            <span className="text-stone/70 ms-2 font-mono">· {row.ownerPhone}</span>
          )}
        </p>
        <p className="mt-3">
          {seller.adminApprovedAt ? (
            <span className="border-sage text-sage rounded-pill border px-2.5 py-0.5 text-caption uppercase tracking-[1px]">
              Approved
            </span>
          ) : (
            <span className="border-amber text-amber rounded-pill border px-2.5 py-0.5 text-caption uppercase tracking-[1px]">
              Pending review
            </span>
          )}
        </p>
      </header>

      <div className="flex flex-col gap-6">
        <Card>
          <h2 className="font-serif text-h3 mb-2">Verification</h2>
          <p className="text-body-sm text-stone mb-4">
            New sellers can prepare listings but can't publish until you approve the account.
            Approve once you've checked their identity, business, and bank details; put back on hold
            if a problem surfaces.
          </p>

          {seller.adminApprovedAt ? (
            <div className="border-sage/40 bg-sage/5 rounded-card border p-4">
              <p className="text-body-sm text-ink">
                <span className="text-label text-sage uppercase tracking-[1.5px]">Approved</span> ·{" "}
                {formatDate(seller.adminApprovedAt)}
              </p>
              {seller.adminReviewNote && (
                <p className="text-body-sm text-ink mt-2 whitespace-pre-line">
                  {seller.adminReviewNote}
                </p>
              )}
              <form action={revokeSellerApproval} className="mt-4 flex flex-col gap-2">
                <input type="hidden" name="sellerId" value={seller.id} />
                <textarea
                  name="reason"
                  required
                  minLength={8}
                  maxLength={500}
                  rows={2}
                  placeholder="Reason for putting back on hold (audit-logged)"
                  className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
                />
                <button
                  type="submit"
                  className="text-body-sm text-stone hover:text-ink self-start underline-offset-4 hover:underline"
                >
                  Put back on hold
                </button>
              </form>
            </div>
          ) : (
            <form action={approveSeller} className="flex flex-col gap-3">
              <input type="hidden" name="sellerId" value={seller.id} />
              <label className="block">
                <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                  Internal note (optional, audit-logged)
                </span>
                <textarea
                  name="note"
                  maxLength={500}
                  rows={2}
                  placeholder="Anything worth recording about this approval"
                  className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
                />
                <span className="text-caption text-stone mt-1 block">
                  The seller never sees this.
                </span>
              </label>
              <label className="block">
                <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                  Message to the seller (optional)
                </span>
                <textarea
                  name="sellerNote"
                  maxLength={500}
                  rows={2}
                  placeholder="A welcome note, or anything they should do first"
                  className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
                />
                <span className="text-caption text-stone mt-1 block">
                  Shown on their dashboard. Write it to be read by them.
                </span>
              </label>
              <button
                type="submit"
                className="bg-ink text-paper text-body-sm hover:bg-ink/90 inline-flex items-center justify-center self-start rounded-card px-4 py-2 font-medium transition-colors"
              >
                Approve seller
              </button>
            </form>
          )}
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-2">Message to the seller</h2>
          <p className="text-body-sm text-stone mb-4">
            Ask for a correction without approving or rejecting. This appears on the seller's
            dashboard the moment you send it, and stays there until you clear it.
          </p>

          {seller.reviewNoteForSeller ? (
            <div className="border-amber/40 bg-amber-l/20 rounded-card mb-4 border p-4">
              <p className="text-label text-stone uppercase tracking-[1.5px]">
                Currently showing to the seller
                {seller.reviewNoteForSellerAt && ` · ${formatDate(seller.reviewNoteForSellerAt)}`}
              </p>
              <p className="text-body-sm text-ink mt-2 whitespace-pre-line">
                {seller.reviewNoteForSeller}
              </p>
              <form action={clearSellerReviewNote} className="mt-3">
                <input type="hidden" name="sellerId" value={seller.id} />
                <button
                  type="submit"
                  className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
                >
                  Clear this message
                </button>
              </form>
            </div>
          ) : (
            <p className="text-body-sm text-stone mb-4 italic">
              No message showing on their dashboard right now.
            </p>
          )}

          <form action={sendSellerReviewNote} className="flex flex-col gap-2">
            <input type="hidden" name="sellerId" value={seller.id} />
            <textarea
              name="sellerNote"
              required
              minLength={8}
              maxLength={500}
              rows={3}
              placeholder="e.g. Your PAN scan is cut off on the right edge — please re-upload it with all four corners visible."
              className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
            />
            <button
              type="submit"
              className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper self-start rounded-card border px-4 py-2 transition-colors"
            >
              Send to seller
            </button>
          </form>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-2">Payout details</h2>
          <p className="text-body-sm text-stone mb-4">
            Everything you need to transfer this seller's earnings. Account number shown in full —
            this page is admin-only.
          </p>
          {bank ? (
            <dl className="grid grid-cols-1 gap-y-3 text-body-sm sm:grid-cols-2">
              <Field label="Account holder" value={bank.accountHolderName} />
              <Field label="Bank" value={bank.bankName ?? "—"} />
              <Field
                label="Account number"
                value={accountNumberPlain ?? `••••${bank.accountNumberLast4}`}
                sub={accountNumberPlain ? undefined : "Couldn't decrypt — last 4 only"}
              />
              <Field label="IFSC" value={bank.ifsc} />
              <Field label="Phone" value={row.ownerPhone ?? "—"} />
              <Field label="Email" value={row.ownerEmail ?? "—"} />
              <Field
                label="Penny-drop"
                value={bank.verified ? "Verified" : "Not verified"}
                sub={bank.verifiedName ?? undefined}
              />
            </dl>
          ) : (
            <p className="text-body-sm text-stone">
              No bank account on file yet — the seller hasn't finished the bank step.
              {row.ownerPhone && ` Phone on file: ${row.ownerPhone}.`}
            </p>
          )}
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-2">Compliance & documents</h2>
          <p className="text-body-sm text-stone mb-4">
            What the seller submitted — cross-check the numbers against the uploaded documents
            before approving.
          </p>

          <dl className="grid grid-cols-2 gap-y-3 text-body-sm md:grid-cols-3">
            <Field label="Business type" value={seller.businessType ?? "—"} />
            <Field label="Pincode" value={seller.pincode ?? "—"} />
            <Field
              label="Aadhaar"
              value={seller.aadhaarVerified ? "Verified (OTP)" : "Not verified"}
            />
            <Field
              label="PAN"
              value={panPlain ?? (seller.panNumber ? "On file (encrypted)" : "—")}
              sub={seller.panVerified ? "Verified" : seller.panNumber ? "Unverified" : undefined}
            />
            <Field
              label="GST number"
              value={seller.gstNumber ?? "—"}
              sub={seller.gstVerified ? "Verified" : seller.gstNumber ? "Unverified" : undefined}
            />
            <Field
              label="IEC code"
              value={seller.iecCode ?? "—"}
              sub={seller.iecVerified ? "Verified" : seller.iecCode ? "Unverified" : undefined}
            />
          </dl>

          <h3 className="text-label text-stone mt-6 mb-2 uppercase tracking-[1.5px]">
            Bank account
          </h3>
          {bank ? (
            <dl className="grid grid-cols-2 gap-y-3 text-body-sm md:grid-cols-3">
              <Field label="Account holder" value={bank.accountHolderName} />
              <Field label="IFSC" value={bank.ifsc} />
              <Field label="Bank" value={bank.bankName ?? "—"} />
              <Field label="Account (last 4)" value={`••••${bank.accountNumberLast4}`} />
              <Field
                label="Penny-drop"
                value={bank.verified ? "Verified" : "Not verified"}
                sub={bank.verifiedName ?? undefined}
              />
            </dl>
          ) : (
            <p className="text-body-sm text-stone">No bank account on file yet.</p>
          )}

          <h3 className="text-label text-stone mt-6 mb-2 uppercase tracking-[1.5px]">
            Uploaded documents
          </h3>
          {kycDocs.length === 0 ? (
            <p className="text-body-sm text-stone">No documents uploaded.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {kycDocs.map((d) => (
                <li
                  key={d.name}
                  className="border-mist text-body-sm flex items-center justify-between gap-3 border-b pb-2 last:border-b-0"
                >
                  <span className="text-ink capitalize">
                    {d.kind}
                    <span className="text-stone/60 ms-2 font-mono normal-case">{d.name}</span>
                  </span>
                  {d.signedUrl ? (
                    <a
                      href={d.signedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-ink shrink-0 underline underline-offset-4"
                    >
                      View
                    </a>
                  ) : (
                    <span className="text-stone shrink-0">unavailable</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="text-caption text-stone mt-3">
            Document links expire in an hour — the KYC bucket stays private.
          </p>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-4">Snapshot</h2>
          <dl className="grid grid-cols-2 gap-y-3 text-body-sm md:grid-cols-3">
            <Row label="Tier" value={seller.tier} />
            <Row label="Total orders" value={formatNumber(seller.totalOrders)} />
            <Row
              label="Avg rating"
              value={seller.avgRating != null ? seller.avgRating.toFixed(1) : "—"}
            />
            <Row label="GST verified" value={seller.gstVerified ? "Yes" : "No"} />
            <Row label="IEC verified" value={seller.iecVerified ? "Yes" : "No"} />
            <Row label="Joined" value={formatDate(seller.createdAt)} />
            <Row
              label="City"
              value={[seller.city, seller.state].filter(Boolean).join(", ") || "—"}
            />
            <Row
              label="Onboarded"
              value={seller.onboardingCompletedAt ? formatDate(seller.onboardingCompletedAt) : "—"}
            />
            <Row label="Story" value={seller.storyPublished ? "Published" : "Draft"} />
          </dl>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-2">Reach & online presence</h2>
          <p className="text-body-sm text-stone mb-4">What the seller shared at onboarding.</p>
          <dl className="grid grid-cols-2 gap-y-3 text-body-sm md:grid-cols-3">
            <Field
              label="Ships internationally"
              value={
                seller.shipsInternationally == null
                  ? "Not answered"
                  : seller.shipsInternationally
                    ? "Yes"
                    : "Not yet"
              }
            />
          </dl>
          <div className="mt-4 flex flex-col gap-3">
            <div>
              <dt className="text-label text-stone uppercase tracking-[1.5px]">Social media</dt>
              <dd className="text-body-sm text-ink mt-0.5 whitespace-pre-line break-words">
                {seller.socialLinks ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-label text-stone uppercase tracking-[1.5px]">
                Other platforms / online presence
              </dt>
              <dd className="text-body-sm text-ink mt-0.5 whitespace-pre-line break-words">
                {seller.otherPlatforms ?? "—"}
              </dd>
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-2">Tier override</h2>
          <p className="text-body-sm text-stone mb-4">
            Pinning sets the seller's tier explicitly and the nightly evaluator stops touching them.
            Use sparingly — most tier changes should happen automatically off the trust rollups.
          </p>

          {seller.tierOverrideAt ? (
            <div className="border-amber/40 bg-amber/5 rounded-card border p-4">
              <p className="text-body-sm text-ink">
                <span className="text-label text-amber uppercase tracking-[1.5px]">
                  Tier pinned
                </span>{" "}
                · {formatDate(seller.tierOverrideAt)}
              </p>
              {seller.tierOverrideReason && (
                <p className="text-body-sm text-ink mt-2 whitespace-pre-line">
                  {seller.tierOverrideReason}
                </p>
              )}
              <form action={clearTierOverride} className="mt-3">
                <input type="hidden" name="sellerId" value={seller.id} />
                <button
                  type="submit"
                  className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
                >
                  Release the pin
                </button>
              </form>
            </div>
          ) : (
            <form action={overrideSellerTier} className="flex flex-col gap-3">
              <input type="hidden" name="sellerId" value={seller.id} />
              <label className="block">
                <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                  Pin tier to
                </span>
                <select
                  name="tier"
                  defaultValue={seller.tier}
                  className="border-mist bg-paper focus:border-ink text-body w-full max-w-xs rounded-card border px-3 py-2 outline-none"
                >
                  <option value="new">New</option>
                  <option value="verified">haat verified</option>
                  <option value="trade">Trade</option>
                </select>
              </label>
              <label className="block">
                <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                  Reason (audit-logged)
                </span>
                <textarea
                  name="reason"
                  required
                  minLength={8}
                  maxLength={500}
                  rows={3}
                  placeholder="What's driving the override?"
                  className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
                />
              </label>
              <button
                type="submit"
                className="bg-ink text-paper text-body-sm hover:bg-ink/90 inline-flex items-center justify-center self-start rounded-card px-4 py-2 font-medium transition-colors"
              >
                Pin tier
              </button>
            </form>
          )}
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-2">Suspension</h2>
          <p className="text-body-sm text-stone mb-4">
            Suspended sellers can't accept new orders. Their published listings hide from the
            storefront until you lift the suspension.
          </p>

          {seller.suspendedAt ? (
            <div className="border-madder/40 bg-madder/5 rounded-card border p-4">
              <p className="text-body-sm text-ink">
                <span className="text-label text-madder uppercase tracking-[1.5px]">Suspended</span>{" "}
                · {formatDate(seller.suspendedAt)}
              </p>
              {seller.suspendedReason && (
                <p className="text-body-sm text-ink mt-2 whitespace-pre-line">
                  {seller.suspendedReason}
                </p>
              )}
              <form action={unsuspendSeller} className="mt-3">
                <input type="hidden" name="sellerId" value={seller.id} />
                <button
                  type="submit"
                  className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
                >
                  Lift suspension
                </button>
              </form>
            </div>
          ) : (
            <form action={suspendSeller} className="flex flex-col gap-3">
              <input type="hidden" name="sellerId" value={seller.id} />
              <label className="block">
                <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                  Reason (audit-logged + visible to seller)
                </span>
                <textarea
                  name="reason"
                  required
                  minLength={8}
                  maxLength={500}
                  rows={3}
                  placeholder="What's driving the suspension?"
                  className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
                />
              </label>
              <button
                type="submit"
                className="border-madder text-madder text-body-sm hover:bg-madder hover:text-paper inline-flex items-center justify-center self-start rounded-card border px-4 py-2 font-medium transition-colors"
              >
                Suspend account
              </button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-label text-stone uppercase tracking-[1.5px]">{label}</dt>
      <dd className="text-body-sm text-ink mt-0.5 font-medium">{value}</dd>
    </div>
  );
}

function Field({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <dt className="text-label text-stone uppercase tracking-[1.5px]">{label}</dt>
      <dd className="text-body-sm text-ink mt-0.5 break-words font-medium">{value}</dd>
      {sub && <dd className="text-caption text-stone">{sub}</dd>}
    </div>
  );
}
