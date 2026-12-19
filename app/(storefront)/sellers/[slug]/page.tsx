import { and, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { StoryFreshnessDot } from "@/components/brand/StoryFreshnessDot";
import { TierBadge } from "@/components/brand/TierBadge";
import { Pagination } from "@/components/buyer/category/Pagination";
import { ProductCard } from "@/components/buyer/product/ProductCard";
import { TrustStrip } from "@/components/buyer/seller/TrustStrip";
import { getProfile } from "@/lib/auth/session";
import { totalPagesFor } from "@/lib/buyer/pagination";
import { countSellerProducts, findSellerProducts } from "@/lib/buyer/related";
import { db } from "@/lib/db/client";
import { sellerStories, sellers, users } from "@/lib/db/schema";
import { t } from "@/lib/i18n/t";
import { resolveCurrency } from "@/lib/preferences/currency";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { SELLER_LANGUAGES } from "@/lib/seller/schemas";
import { isStoryFresh } from "@/lib/seller/story-freshness";
import { breadcrumbJsonLd, profilePageJsonLd } from "@/lib/seo/json-ld";
import { siteInfo } from "@/lib/site-info";
import { storyPublicUrl } from "@/lib/storage/story";
import { storyVideoPublicUrl } from "@/lib/storage/story-video";
import { getWishlistProductIds } from "@/lib/wishlist/query";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Pieces per page in "Their work" — same rhythm as the category grids. */
const WORK_PAGE_SIZE = 24;

function parsePage(sp: Record<string, string | string[] | undefined>): number {
  const raw = typeof sp.page === "string" ? Number.parseInt(sp.page, 10) : 1;
  return Number.isFinite(raw) && raw > 1 ? raw : 1;
}

async function loadStory(slug: string) {
  const [row] = await db
    .select({
      story: sellerStories,
      seller: sellers,
      sellerName: users.name,
    })
    .from(sellerStories)
    .innerJoin(sellers, eq(sellers.id, sellerStories.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(sellerStories.slug, slug), isNull(sellerStories.deletedAt)))
    .limit(1);
  return row;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}): Promise<Metadata> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const page = parsePage(sp);
  const row = await loadStory(slug);
  if (!row?.seller.storyPublished) return { title: "Artisan story" };
  const name = sellerDisplayName({
    businessName: row.seller.businessName,
    personalName: row.sellerName,
  });
  const craft = row.story.craft ? ` · ${row.story.craft}` : "";
  // Each catalogue page self-canonicalises, same as the category grids —
  // otherwise pieces only reachable from page 2+ are never discovered.
  const title =
    page > 1 ? t("stories.pageTitle", { title: `${name}${craft}`, page }) : `${name}${craft}`;
  const description =
    row.story.bio ?? "Made in India by hand. One artisan, one workshop, one honest price.";
  const canonical =
    page > 1 ? `${siteInfo.url}/sellers/${slug}?page=${page}` : `${siteInfo.url}/sellers/${slug}`;
  const photo = row.story.workshopPhotos?.[0]?.path;
  const ogImage = photo && /^https?:\/\//.test(photo) ? photo : undefined;
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "profile",
      images: ogImage ? [{ url: ogImage, alt: name }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ogImage ? [ogImage] : undefined,
    },
  };
}

/**
 * Public artisan page — Design System v2 §09 B-06.
 *
 * Renders only when the seller has explicitly published the story.
 * Buyer-side reads always look at the same shape, regardless of how rich
 * the seller's content is, so a barely-written page still feels intentional
 * (TrustStrip falls back to an honest "new shop" line).
 */
export default async function PublicSellerPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const requestedPage = parsePage(sp);
  const row = await loadStory(slug);
  if (!row) notFound();
  const { story, seller, sellerName } = row;
  if (!seller.storyPublished) notFound();

  const videos = story.workshopVideos ?? [];
  const photos = story.workshopPhotos ?? [];
  const hero = photos[0] ? storyPublicUrl(photos[0].path) : null;
  const rest = photos.slice(1);
  const displayName = sellerDisplayName({
    businessName: seller.businessName,
    personalName: sellerName,
  });

  // Catalogue grid — every published piece by this seller, paged 24 at a
  // time (this used to stop silently at 12, so most of a prolific maker's
  // work was unreachable from their own story). An out-of-range ?page=
  // clamps to the last page rather than rendering an empty grid.
  const [totalWork, profile, displayCurrency] = await Promise.all([
    countSellerProducts(seller.id),
    getProfile(),
    resolveCurrency(),
  ]);
  const totalPages = totalPagesFor(totalWork, WORK_PAGE_SIZE);
  const page = Math.min(requestedPage, totalPages);
  const sellerProducts =
    totalWork > 0
      ? await findSellerProducts(seller.id, WORK_PAGE_SIZE, (page - 1) * WORK_PAGE_SIZE)
      : [];
  const wishlistIds = await getWishlistProductIds(profile?.id ?? null);

  const languageLabels =
    seller.languagesSpoken
      ?.map((code) => SELLER_LANGUAGES.find((l) => l.value === code)?.label ?? code)
      .filter(Boolean) ?? [];

  // The story pages were the one editorial surface emitting no structured
  // data at all — the pages carrying the provenance claim an assistant most
  // needs to verify.
  const canonical = `${siteInfo.url}/sellers/${story.slug}`;
  const profileLd = profilePageJsonLd({
    name: displayName,
    url: canonical,
    description: story.bio,
    image: hero ?? null,
    craft: story.craft,
    city: seller.city,
    state: seller.state,
    dateModified: story.storyUpdatedAt?.toISOString() ?? null,
  });
  const breadcrumbLd = breadcrumbJsonLd([
    { name: "Home", url: siteInfo.url },
    { name: "Artisan stories", url: `${siteInfo.url}/stories` },
    { name: displayName, url: canonical },
  ]);

  return (
    <article>
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: typed payload via lib/seo/json-ld
        dangerouslySetInnerHTML={{ __html: JSON.stringify(profileLd) }}
      />
      {breadcrumbLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: typed payload via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
        />
      )}
      {/* Hero */}
      <section
        className="relative flex min-h-[60vh] items-end overflow-hidden"
        style={
          hero
            ? {
                backgroundImage: `linear-gradient(to top, rgba(20,17,12,0.55), rgba(20,17,12,0.05)), url(${hero})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : { backgroundColor: "var(--color-bone-d)" }
        }
      >
        <div className="mx-auto w-full max-w-[1080px] px-6 py-16 md:px-8 md:py-20">
          <div className="mb-4 flex items-center gap-3">
            <TierBadge tier={seller.tier} />
            {isStoryFresh(story.storyUpdatedAt) && <StoryFreshnessDot />}
            {seller.city && (
              <span
                className={`text-caption uppercase tracking-[2px] ${
                  hero ? "text-paper/80" : "text-stone"
                }`}
              >
                {seller.city}
                {seller.state ? `, ${seller.state}` : ""}
              </span>
            )}
          </div>
          <h1
            className={`font-serif text-h1 md:text-hero max-w-3xl leading-[1.05] md:leading-[0.95] tracking-[-1px] md:tracking-[-2.5px] break-words ${
              hero ? "text-paper" : "text-ink"
            }`}
          >
            {displayName}
          </h1>
          {story.craft && (
            <p
              className={`mt-3 font-serif text-[18px] md:text-[22px] italic ${
                hero ? "text-paper/90" : "text-stone"
              }`}
            >
              {story.craft}
            </p>
          )}
        </div>
      </section>

      {/* Trust strip */}
      <section className="border-mist border-b">
        <div className="mx-auto max-w-[1080px] px-6 py-10 md:px-8">
          <TrustStrip
            totalOrders={seller.totalOrders}
            avgRating={seller.avgRating}
            onTimeDeliveryRate={seller.onTimeDeliveryRate}
          />
        </div>
      </section>

      {/* Bio */}
      {story.bio && (
        <section className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-24">
          <p className="font-serif text-[22px] leading-[1.5] text-ink">{story.bio}</p>
        </section>
      )}

      {/* Workshop photos */}
      {rest.length > 0 && (
        <section className="mx-auto max-w-[1280px] px-6 pb-16 md:px-8 md:pb-24">
          <h2 className="font-serif text-h3 mb-6">From the workshop</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {rest.map((p) => (
              <figure
                key={p.path}
                className="border-mist bg-bone-d relative aspect-[4/5] overflow-hidden rounded-card border"
              >
                <Image
                  src={storyPublicUrl(p.path)}
                  alt={p.alt ?? ""}
                  fill
                  sizes="(min-width: 1024px) 33vw, 50vw"
                  className="object-cover"
                />
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* Workshop videos — the craft in motion. Deliberately preload="none":
          these sit below the fold on a page many buyers reach over mobile
          data, and pulling six clips' worth of metadata before anyone presses
          play is a cost paid by the person least able to afford it. */}
      {videos.length > 0 && (
        <section className="mx-auto max-w-[1280px] px-6 pb-16 md:px-8 md:pb-24">
          <h2 className="font-serif text-h3 mb-2">The work in motion</h2>
          <p className="text-body-sm text-stone mb-6 max-w-prose">
            Filmed in the workshop by the maker.
          </p>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {videos.map((v) => (
              <figure key={v.path}>
                <video
                  src={storyVideoPublicUrl(v.path)}
                  poster={v.posterPath ? storyVideoPublicUrl(v.posterPath) : undefined}
                  controls
                  playsInline
                  preload="none"
                  className="border-mist bg-bone-d aspect-video w-full rounded-card border object-cover"
                >
                  <track kind="captions" />
                </video>
                {v.caption && (
                  <figcaption className="text-body-sm text-stone mt-2">{v.caption}</figcaption>
                )}
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* Origin story */}
      {story.originStory && (
        <section className="bg-bone-d">
          <div className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-24">
            <h2 className="font-serif text-h3 mb-6">How this began</h2>
            <p className="text-body whitespace-pre-line leading-[1.7] text-ink">
              {story.originStory}
            </p>
          </div>
        </section>
      )}

      {/* Languages */}
      {languageLabels.length > 0 && (
        <section className="mx-auto max-w-[720px] px-6 py-12 md:px-8">
          <p className="text-caption text-stone uppercase tracking-[1.5px] mb-2">Speaks</p>
          <p className="text-body text-ink">{languageLabels.join(" · ")}</p>
        </section>
      )}

      {/* Catalogue — every published piece by this seller, paged. The id is
          the scroll target for the pagination links, so moving to page 2
          lands on the grid rather than back at the hero. */}
      <section
        id="work"
        aria-label={`Work by ${displayName}`}
        className="mx-auto max-w-[1080px] scroll-mt-24 px-6 pb-24 md:px-8"
      >
        <div className="border-mist border-t pt-10">
          <div className="mb-8 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <h2 className="font-serif text-h2 text-ink leading-tight">
              {sellerProducts.length > 0 ? t("stories.theirWork") : t("stories.firstPiecesComing")}
            </h2>
            {totalWork > 0 && (
              <p className="text-body-sm text-stone tabular-nums">
                {totalPages > 1
                  ? t("stories.workRange", {
                      from: (page - 1) * WORK_PAGE_SIZE + 1,
                      to: (page - 1) * WORK_PAGE_SIZE + sellerProducts.length,
                      total: totalWork.toLocaleString("en-US"),
                    })
                  : totalWork === 1
                    ? t("browse.onePiece")
                    : t("browse.pieces", { count: totalWork })}
              </p>
            )}
          </div>
          {sellerProducts.length > 0 ? (
            <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-6 sm:gap-y-6 lg:grid-cols-3">
              {sellerProducts.map((item) => (
                <li key={item.id}>
                  <ProductCard
                    item={item}
                    initialSaved={wishlistIds.has(item.id)}
                    isAuthenticated={profile !== null}
                    displayCurrency={displayCurrency}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body text-stone max-w-prose leading-relaxed">
              {displayName} is preparing their first listings. Follow the journal and you'll see
              their pieces the moment they land.
            </p>
          )}
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalWork}
            hrefForPage={(p) =>
              p > 1 ? `/sellers/${story.slug}?page=${p}#work` : `/sellers/${story.slug}#work`
            }
          />
        </div>
      </section>
    </article>
  );
}
