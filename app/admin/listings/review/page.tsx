import { asc, desc, eq } from "drizzle-orm";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { approveProductReview, rejectProductReview } from "@/lib/admin/listing-review-actions";
import {
  type ReviewSlaBucket,
  reviewSlaBucket,
  reviewSlaLabel,
  ruleHistogram,
} from "@/lib/admin/review-queue-stats";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { productMedia, products, sellers, users } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { productPhotoPublicUrl } from "@/lib/storage/products";

export const metadata = { title: "Review queue" };

/**
 * Admin review queue (P2.C094 stub).
 *
 * Listings in status="review" — the ones the AI flagged or our deterministic
 * scans caught. Each row shows the why (flagged_reasons), the seller, and
 * two actions: Approve (back to draft, seller publishes when ready) and
 * Reject + reason (archived, reason recorded in the row + audit log).
 *
 * Polish (filters, SLA timers, per-rule statistics) lands at P6.C002.
 */
export default async function AdminReviewQueuePage() {
  // Page-level check: layouts don't re-run on client navigation, so the
  // layout's requireAdmin alone doesn't guard this page's data.
  await requireAdmin("/admin/listings/review");
  const rows = await db
    .select({
      id: products.id,
      titleEn: products.titleEn,
      descriptionEn: products.descriptionEn,
      flaggedReasons: products.flaggedReasons,
      restrictedGoodsFlag: products.restrictedGoodsFlag,
      updatedAt: products.updatedAt,
      sellerBusinessName: sellers.businessName,
      sellerEmail: users.email,
      sellerCity: sellers.city,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(eq(products.status, "review"))
    .orderBy(asc(products.updatedAt), desc(products.id));

  const histogram = ruleHistogram(rows);
  const overdueCount = rows.filter((r) => reviewSlaBucket(r.updatedAt) === "overdue").length;

  return (
    <div>
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="font-serif text-h1">Review queue</h1>
        <span className="text-body-sm text-stone">
          {rows.length} {rows.length === 1 ? "listing" : "listings"} waiting
          {overdueCount > 0 && (
            <span className="text-madder ms-2 font-medium">· {overdueCount} overdue</span>
          )}
        </span>
      </div>

      {histogram.length > 0 && (
        <div className="border-mist bg-paper mb-6 flex flex-wrap gap-2 rounded-card border p-3">
          <p className="text-label text-stone me-2 uppercase tracking-[1.5px] self-center">
            By rule
          </p>
          {histogram.map((h) => (
            <span
              key={h.rule}
              className="border-mist bg-bone-d/40 text-body-sm text-ink rounded-full border px-3 py-1"
            >
              {labelForRule(h.rule)} · {h.count}
            </span>
          ))}
        </div>
      )}

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="Nothing to review."
            description="Restricted-goods or counterfeit hits land here. When they do, you'll see them, the seller, and why we flagged."
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((r) => (
            <ReviewRow key={r.id} row={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

function SlaPill({ bucket, label }: { bucket: ReviewSlaBucket; label: string }) {
  const classes =
    bucket === "fresh"
      ? "bg-sage/10 text-sage border border-sage/40"
      : bucket === "soon"
        ? "bg-amber/15 text-amber border border-amber/40"
        : "bg-madder/15 text-madder border border-madder/40";
  return (
    <span className={`text-caption inline-flex items-center rounded-full px-2 py-0.5 ${classes}`}>
      {bucket === "overdue" ? "Overdue · " : ""}
      {label}
    </span>
  );
}

function labelForRule(rule: string): string {
  if (rule === "counterfeit") return "Counterfeit";
  if (rule === "restricted_goods") return "Restricted goods";
  if (rule === "admin_override") return "Admin override";
  return "Other";
}

async function ReviewRow({
  row,
}: {
  row: {
    id: string;
    titleEn: string;
    descriptionEn: string | null;
    flaggedReasons: string[] | null;
    restrictedGoodsFlag: boolean;
    updatedAt: Date;
    sellerBusinessName: string | null;
    sellerEmail: string | null;
    sellerCity: string | null;
  };
}) {
  const [hero] = await db
    .select({
      storagePath: productMedia.storagePath,
      url: productMedia.url,
    })
    .from(productMedia)
    .where(eq(productMedia.productId, row.id))
    .orderBy(asc(productMedia.position))
    .limit(1);
  const heroUrl = hero ? (hero.url ?? productPhotoPublicUrl(hero.storagePath)) : null;
  const reasons = Array.isArray(row.flaggedReasons) ? row.flaggedReasons : [];

  return (
    <li className="border-mist bg-paper rounded-card flex flex-col gap-4 border p-5 md:flex-row">
      <div className="border-mist bg-bone-d aspect-square w-24 shrink-0 overflow-hidden rounded-card border">
        {heroUrl ? (
          // biome-ignore lint/performance/noImgElement: Supabase Storage public URL, Next/Image needs remote pattern wiring (P6)
          <img src={heroUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <span className="text-stone/60 flex h-full w-full items-center justify-center text-caption">
            ·
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">
          {row.sellerBusinessName ?? "Unknown seller"}
          {row.sellerCity && <span className="text-stone/70"> · {row.sellerCity}</span>}
          {row.sellerEmail && (
            <span className="text-stone/70 font-mono normal-case"> · {row.sellerEmail}</span>
          )}
        </p>
        <h2 className="font-serif text-h3 text-ink mb-2">{row.titleEn || "Untitled draft"}</h2>
        <p className="text-body-sm text-stone mb-3 line-clamp-3 leading-relaxed">
          {row.descriptionEn || "(no description)"}
        </p>

        {reasons.length > 0 && (
          <div className="border-amber/40 bg-amber-l/30 mb-3 rounded-card border p-3">
            <p className="text-caption text-stone uppercase tracking-[1.5px] mb-1">Why flagged</p>
            <ul className="text-body-sm text-ink flex flex-col gap-1">
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-caption text-stone flex items-center gap-2">
          <SlaPill bucket={reviewSlaBucket(row.updatedAt)} label={reviewSlaLabel(row.updatedAt)} />
          <span>Last edited {formatDate(row.updatedAt)}</span>
        </p>
      </div>

      <div className="flex shrink-0 flex-col gap-2 md:w-56">
        <form action={approveProductReview}>
          <input type="hidden" name="productId" value={row.id} />
          <button
            type="submit"
            className="bg-ink text-paper hover:bg-ink-soft w-full rounded-button px-4 py-2 text-body-sm transition-colors"
          >
            Approve — return to draft
          </button>
        </form>
        <form action={rejectProductReview} className="flex flex-col gap-1">
          <input type="hidden" name="productId" value={row.id} />
          <input
            type="text"
            name="reason"
            placeholder="Reason (sent to seller)"
            required
            minLength={4}
            maxLength={400}
            className="border-mist focus:border-ink bg-paper text-body-sm rounded-input border px-3 py-1.5 outline-none transition-colors"
          />
          <button
            type="submit"
            className="border-brick text-brick hover:bg-brick-l w-full rounded-button border px-4 py-2 text-body-sm transition-colors"
          >
            Reject + archive
          </button>
        </form>
      </div>
    </li>
  );
}
