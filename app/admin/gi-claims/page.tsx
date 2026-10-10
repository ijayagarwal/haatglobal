import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { dismissGiClaim, verifyGiClaim } from "@/lib/admin/gi-actions";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { productMedia, products, sellers, users } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { productPhotoPublicUrl } from "@/lib/storage/products";

export const metadata = { title: "GI claims" };

/**
 * Admin GI-claim queue.
 *
 * Listings where a seller claimed a Geographical Indication (giTagRegion set)
 * but the claim isn't yet certified. Verifying lights the brass GI stamp +
 * surfaces the piece in "GI Treasures"; dismissing clears the claim. The
 * brass stamp itself is never rendered here — it's reserved for the
 * storefront, and only after verification.
 */
export default async function AdminGiClaimsPage() {
  // Page-level check: layouts don't re-run on client navigation, so the
  // layout's requireAdmin alone doesn't guard this page's data.
  await requireAdmin("/admin/gi-claims");
  const rows = await db
    .select({
      id: products.id,
      titleEn: products.titleEn,
      giTagRegion: products.giTagRegion,
      status: products.status,
      slug: products.slug,
      updatedAt: products.updatedAt,
      sellerBusinessName: sellers.businessName,
      sellerEmail: users.email,
      sellerCity: sellers.city,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(isNotNull(products.giTagRegion), eq(products.giTagCertified, false)))
    .orderBy(asc(products.updatedAt), desc(products.id));

  return (
    <div>
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="font-serif text-h1">GI claims</h1>
        <span className="text-body-sm text-stone">
          {rows.length} {rows.length === 1 ? "claim" : "claims"} to verify
        </span>
      </div>

      <p className="text-body-sm text-stone mb-6 max-w-2xl leading-relaxed">
        Sellers claim a Geographical Indication; you confirm it against the official registry before
        the brass GI stamp goes live. Verifying lights the stamp and lists the piece in GI
        Treasures. Dismissing clears the claim.
      </p>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No GI claims waiting."
            description="When a seller marks a product as GI-tagged, it lands here for you to verify against the registry."
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((r) => (
            <GiRow key={r.id} row={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

async function GiRow({
  row,
}: {
  row: {
    id: string;
    titleEn: string;
    giTagRegion: string | null;
    status: string;
    slug: string | null;
    updatedAt: Date;
    sellerBusinessName: string | null;
    sellerEmail: string | null;
    sellerCity: string | null;
  };
}) {
  const [hero] = await db
    .select({ storagePath: productMedia.storagePath, url: productMedia.url })
    .from(productMedia)
    .where(eq(productMedia.productId, row.id))
    .orderBy(asc(productMedia.position))
    .limit(1);
  const heroUrl = hero ? (hero.url ?? productPhotoPublicUrl(hero.storagePath)) : null;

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

        <div className="border-mist bg-bone-d/40 mb-3 rounded-card border p-3">
          <p className="text-caption text-stone uppercase tracking-[1.5px] mb-1">Claimed GI</p>
          <p className="text-body text-ink">{row.giTagRegion}</p>
        </div>

        <p className="text-caption text-stone">
          {row.status === "published" ? "Live listing" : `Status: ${row.status}`} · last edited{" "}
          {formatDate(row.updatedAt)}
          {row.slug && (
            <>
              {" · "}
              <a
                href={`/products/${row.slug}`}
                className="text-ink underline underline-offset-4"
                target="_blank"
                rel="noreferrer"
              >
                View listing
              </a>
            </>
          )}
        </p>
      </div>

      <div className="flex shrink-0 flex-col gap-2 md:w-56">
        <form action={verifyGiClaim}>
          <input type="hidden" name="productId" value={row.id} />
          <button
            type="submit"
            className="bg-ink text-paper hover:bg-ink-soft w-full rounded-button px-4 py-2 text-body-sm transition-colors"
          >
            Verify — light the stamp
          </button>
        </form>
        <form action={dismissGiClaim}>
          <input type="hidden" name="productId" value={row.id} />
          <button
            type="submit"
            className="border-brick text-brick hover:bg-brick-l w-full rounded-button border px-4 py-2 text-body-sm transition-colors"
          >
            Dismiss claim
          </button>
        </form>
      </div>
    </li>
  );
}
