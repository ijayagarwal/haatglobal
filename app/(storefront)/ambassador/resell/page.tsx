import { and, eq } from "drizzle-orm";
import Image from "next/image";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { ResaleForm } from "@/components/ambassadors/ResaleForm";
import { ShareLink } from "@/components/ambassadors/ShareLink";
import { setResaleLinkActive } from "@/lib/ambassadors/actions";
import { loadResaleLinks } from "@/lib/ambassadors/dashboard";
import { commissionBpsFor } from "@/lib/ambassadors/queries";
import { earningsPerUnit } from "@/lib/ambassadors/rules";
import { requireAmbassador } from "@/lib/ambassadors/session";
import { db } from "@/lib/db/client";
import { productMedia, products, resaleLinks } from "@/lib/db/schema";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import { formatCurrency } from "@/lib/i18n/format";
import { resolveCurrency } from "@/lib/preferences/currency";
import { effectiveSellerPrice } from "@/lib/pricing/markup";
import { getSettings } from "@/lib/settings";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";

export const metadata = { title: "Resell — Ambassador studio" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /ambassador/resell — Meesho-style reselling, done the haat way.
 *
 * The ambassador sets their own price above haat's for a piece and gets a
 * personal page (/r/CODE-XXXX). Their buyer pays that price on haat — haat
 * collects, ships, clears customs and protects the buyer — and the ambassador
 * earns their margin plus the usual commission once the piece is delivered.
 */
export default async function AmbassadorResellPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { ambassador } = await requireAmbassador("/ambassador/resell");
  const sp = await searchParams;
  const productId =
    typeof sp.product === "string" && /^[0-9a-f-]{36}$/i.test(sp.product) ? sp.product : null;

  const [settings, currency] = await Promise.all([getSettings("ambassadors"), resolveCurrency()]);
  const bps = commissionBpsFor(ambassador, settings.commissionBps);
  const fx = staticFxSnapshot();
  const toDisplay = (inr: number) => convertInrMinor(inr, currency, fx);
  const fmt = (inr: number) => formatCurrency(toDisplay(inr), currency, { fromMinor: true });
  const active = ambassador.status === "active";

  // The piece being priced, if one was picked.
  let editing: {
    id: string;
    title: string;
    slug: string;
    photoUrl: string | null;
    listInr: number;
    commissionInr: number;
    maxMarginInr: number;
    existingMarginInr: number | null;
    existingNote: string;
  } | null = null;
  if (productId) {
    const [p] = await db
      .select({
        id: products.id,
        title: products.titleEn,
        slug: products.slug,
        status: products.status,
        bulkOnly: products.bulkOnly,
        basePriceInr: products.basePriceInr,
        sellerPriceInr: products.sellerPriceInr,
      })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    if (p && p.status === "published" && !p.bulkOnly && p.basePriceInr) {
      const [[existing], [photo]] = await Promise.all([
        db
          .select({ margin: resaleLinks.marginInrMinor, note: resaleLinks.note })
          .from(resaleLinks)
          .where(and(eq(resaleLinks.ambassadorId, ambassador.id), eq(resaleLinks.productId, p.id)))
          .limit(1),
        db
          .select({ url: productMedia.url, path: productMedia.storagePath })
          .from(productMedia)
          .where(and(eq(productMedia.productId, p.id), eq(productMedia.isPrimary, true)))
          .limit(1),
      ]);
      editing = {
        id: p.id,
        title: p.title,
        slug: p.slug ?? "",
        photoUrl: photo ? (photo.url ?? productPhotoPublicUrl(photo.path)) : null,
        listInr: p.basePriceInr,
        commissionInr: earningsPerUnit(
          effectiveSellerPrice(p.sellerPriceInr, p.basePriceInr) ?? 0,
          bps,
        ),
        maxMarginInr: Math.floor((p.basePriceInr * settings.resaleMaxMarginBps) / 10_000),
        existingMarginInr: existing?.margin ?? null,
        existingNote: existing?.note ?? "",
      };
    }
  }

  const links = await loadResaleLinks({
    ambassadorId: ambassador.id,
    commissionBps: bps,
    maxMarginBps: settings.resaleMaxMarginBps,
  });

  return (
    <div className="flex flex-col gap-10">
      <header>
        <h2 className="font-serif text-h2 text-ink">Resell at your price</h2>
        <p className="text-body-sm text-stone mt-1 max-w-prose">
          Choose a piece, set your price, share your page. Your buyer pays on haat — we ship it,
          handle customs and protect them — and you earn your margin plus your commission once it's
          delivered. No stock, no packing, no chasing payments.
        </p>
      </header>

      {!active && (
        <p className="border-amber bg-amber-l rounded-card border p-4 text-body-sm text-ink">
          Resale pages open once your ambassador account is active.
        </p>
      )}

      {active && editing && (
        <section className="border-mist bg-paper rounded-card grid gap-6 border p-5 md:grid-cols-[200px_minmax(0,1fr)]">
          <div className="bg-paper border-mist relative aspect-square overflow-hidden rounded-xs border">
            {editing.photoUrl && (
              <Image src={editing.photoUrl} alt="" fill sizes="200px" className="object-contain" />
            )}
          </div>
          <div>
            <p className="font-serif text-h3 text-ink leading-tight">{editing.title}</p>
            <Link
              href={`/products/${editing.slug}`}
              className="text-caption text-stone underline underline-offset-4"
            >
              View on haat
            </Link>
            <div className="mt-5 max-w-md">
              <ResaleForm
                productId={editing.id}
                currency={currency}
                listMinor={toDisplay(editing.listInr)}
                commissionMinor={toDisplay(editing.commissionInr)}
                maxMarginMinor={toDisplay(editing.maxMarginInr)}
                initialSellingMinor={
                  editing.existingMarginInr !== null
                    ? toDisplay(editing.listInr + editing.existingMarginInr)
                    : Math.ceil((toDisplay(editing.listInr) * 1.2) / 100) * 100
                }
                initialNote={editing.existingNote}
              />
            </div>
          </div>
        </section>
      )}

      {active && productId && !editing && (
        <p className="border-mist bg-paper rounded-card text-body-sm text-stone border p-5">
          That piece isn't available to resell right now.{" "}
          <Link href="/ambassador/share" className="text-ink underline underline-offset-4">
            Pick another
          </Link>
          .
        </p>
      )}

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-serif text-h3 text-ink">Your resale pages</h3>
          <Link
            href="/ambassador/share"
            className="text-body-sm text-ink underline underline-offset-4"
          >
            + Choose a piece to resell
          </Link>
        </div>
        {links.length === 0 ? (
          <p className="border-mist bg-paper rounded-card text-body-sm text-stone border p-5">
            No resale pages yet. In{" "}
            <Link href="/ambassador/share" className="text-ink underline underline-offset-4">
              Share &amp; earn
            </Link>
            , tap “Resell at your own price” on any piece.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {links.map((l) => {
              const resalePrice = l.listPriceInrMinor + l.effectiveMarginInrMinor;
              const url = `${siteInfo.url}/r/${l.code}`;
              const live = l.active && l.productStatus === "published";
              return (
                <li key={l.id} className="border-mist bg-paper rounded-card border p-4">
                  <div className="flex flex-wrap items-start gap-4">
                    <div className="bg-paper border-mist relative h-16 w-16 shrink-0 overflow-hidden rounded-xs border">
                      {l.photoUrl && (
                        <Image
                          src={l.photoUrl}
                          alt=""
                          fill
                          sizes="64px"
                          className="object-contain"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-body text-ink line-clamp-1">{l.productTitle}</p>
                      <p className="text-caption text-stone mt-0.5">
                        Your price {fmt(resalePrice)} · haat {fmt(l.listPriceInrMinor)} · you earn{" "}
                        <span className="text-sage">
                          {fmt(l.effectiveMarginInrMinor + l.earnPerUnitInrMinor)}
                        </span>{" "}
                        per sale
                      </p>
                      <p className="text-caption text-stone">
                        {l.viewCount} views · {l.orders} orders · earned{" "}
                        {formatCurrency(l.earnedInrMinor, "INR", { fromMinor: true })}
                        {!live && (
                          <span className="text-amber ms-2">
                            {l.productStatus !== "published" ? "piece unavailable" : "paused"}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Link
                        href={`/ambassador/resell?product=${l.productId}`}
                        className="text-caption text-ink underline underline-offset-4"
                      >
                        Edit price
                      </Link>
                      <ActionForm action={setResaleLinkActive} showInline={false}>
                        <input type="hidden" name="linkId" value={l.id} />
                        <input type="hidden" name="active" value={l.active ? "false" : "true"} />
                        <SubmitButton variant="ghost" pendingLabel="…">
                          {l.active ? "Pause" : "Resume"}
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  </div>
                  {live && (
                    <div className="border-mist mt-3 border-t pt-3">
                      <ShareLink
                        url={url}
                        text={`${l.productTitle} — handmade in India:`}
                        compact
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
