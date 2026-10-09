import Image from "next/image";
import Link from "next/link";
import { ShareLink } from "@/components/ambassadors/ShareLink";
import { Pagination } from "@/components/buyer/category/Pagination";
import { loadShareCatalog } from "@/lib/ambassadors/dashboard";
import { commissionBpsFor } from "@/lib/ambassadors/queries";
import { requireAmbassador } from "@/lib/ambassadors/session";
import { totalPagesFor } from "@/lib/buyer/pagination";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import { formatCurrency } from "@/lib/i18n/format";
import { resolveCurrency } from "@/lib/preferences/currency";
import { getSettings } from "@/lib/settings";
import { bpsLabel } from "@/lib/settings/schema";
import { siteInfo } from "@/lib/site-info";

export const metadata = { title: "Share & earn — Ambassador studio" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const PAGE_SIZE = 24;

/**
 * /ambassador/share — the catalogue through an ambassador's eyes: every
 * piece with what it earns them per sale, and one-tap share links that carry
 * their code.
 */
export default async function AmbassadorSharePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { ambassador } = await requireAmbassador("/ambassador/share");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const page = Math.max(1, Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1);

  const settings = await getSettings("ambassadors");
  const bps = commissionBpsFor(ambassador, settings.commissionBps);
  const [{ items, total }, currency] = await Promise.all([
    loadShareCatalog({
      ambassadorId: ambassador.id,
      commissionBps: bps,
      q,
      page,
      pageSize: PAGE_SIZE,
    }),
    resolveCurrency(),
  ]);
  const fx = staticFxSnapshot();
  const money = (inrMinor: number) =>
    formatCurrency(convertInrMinor(inrMinor, currency, fx), currency, { fromMinor: true });
  const active = ambassador.status === "active";
  const hrefFor = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return qs ? `/ambassador/share?${qs}` : "/ambassador/share";
  };

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-serif text-h2 text-ink">Share &amp; earn</h2>
          <p className="text-body-sm text-stone mt-1 max-w-prose">
            Earn {bpsLabel(bps)} of the maker's price on everything your buyer orders within{" "}
            {settings.cookieDays} days. The figure on each piece is what one sale of it earns you.
          </p>
        </div>
        <form method="get" className="flex w-full max-w-sm gap-2">
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search pieces or makers…"
            aria-label="Search pieces"
            className="border-mist bg-paper text-body-sm h-10 w-full rounded-xs border px-3"
          />
          <button type="submit" className="bg-ink text-paper rounded-xs px-4 text-body-sm">
            Search
          </button>
        </form>
      </header>

      {!active && (
        <p className="border-amber bg-amber-l rounded-card mb-6 border p-4 text-body-sm text-ink">
          Your links start earning once your ambassador account is active.
        </p>
      )}

      {items.length === 0 ? (
        <p className="border-mist bg-paper rounded-card text-body-sm text-stone border p-6">
          {q
            ? `Nothing matches “${q}”. Try a craft, a material or a maker's name.`
            : "No pieces to share yet."}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const url = `${siteInfo.url}/products/${item.slug}?amb=${ambassador.code}`;
            return (
              <li
                key={item.id}
                className="border-mist bg-paper rounded-card flex flex-col overflow-hidden border"
              >
                <Link
                  href={`/products/${item.slug}`}
                  className="bg-paper relative block aspect-[4/3]"
                >
                  {item.photoUrl ? (
                    <Image
                      src={item.photoUrl}
                      alt=""
                      fill
                      sizes="(min-width:1024px) 320px, (min-width:640px) 45vw, 90vw"
                      className="object-contain"
                    />
                  ) : null}
                </Link>
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="min-w-0">
                    <p className="text-body text-ink line-clamp-2 leading-snug">{item.title}</p>
                    {item.sellerName && (
                      <p className="text-caption text-stone mt-0.5">{item.sellerName}</p>
                    )}
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-body-sm text-stone">
                      Buyers pay {money(item.listPriceInrMinor)}
                    </span>
                    <span className="text-body-sm text-sage font-medium">
                      You earn {money(item.earnPerUnitInrMinor)}
                    </span>
                  </div>
                  <div className="mt-auto flex flex-col gap-2">
                    <ShareLink url={url} text={`${item.title} — made in India, on haat:`} compact />
                    <Link
                      href={`/ambassador/resell?product=${item.id}`}
                      className="text-caption text-ink underline underline-offset-4"
                    >
                      {item.resaleLinkCode
                        ? "Edit your resale price"
                        : "Resell at your own price →"}
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Pagination
        currentPage={page}
        totalPages={totalPagesFor(total, PAGE_SIZE)}
        totalItems={total}
        hrefForPage={hrefFor}
      />
    </div>
  );
}
