import { and, eq, isNotNull, lte } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { isLiveCategory } from "@/lib/categories/live";
import { loadPublishedRegions } from "@/lib/crafts/query";
import { MIN_REGION_PRODUCTS } from "@/lib/crafts/regions";
import { db } from "@/lib/db/client";
import { categories, collections, products, sellerStories, sellers } from "@/lib/db/schema";
import { GUIDES } from "@/lib/guides/registry";
import { HELP_ARTICLES, HELP_CORPUS_REVIEWED } from "@/lib/help/articles";
import { DESTINATION_GUIDES } from "@/lib/seo/destinations";
import { siteInfo } from "@/lib/site-info";

/**
 * /sitemap.xml — emitted from this file by Next.js. Plan P6.C046.
 *
 * Composition:
 *
 *   • Static marketing surfaces (home, about, contact, legal,
 *     collections index, B2B, seller marketing) — high priority,
 *     daily revalidation.
 *   • Categories — every active category from the taxonomy.
 *   • Products — every published listing. lastModified is the
 *     product's updatedAt so Google re-crawls after edits.
 *   • Collections — every live collection (publishedAt <= now).
 *   • Seller story pages — every published artisan story.
 *
 * Internal surfaces (admin, field-rep, search-with-filter URLs,
 * /tokens, design system showcase) are excluded — robots.ts
 * disallows them as well.
 *
 * 50,000-URL hard limit per spec is well clear of MVP scale; if
 * the catalogue grows past that, swap to a sitemap-index.
 */

const PRIORITY = {
  home: 1.0,
  category: 0.9,
  collection: 0.9,
  product: 0.8,
  seller: 0.7,
  static: 0.6,
} as const;

const STATIC_ROUTES: Array<{
  path: string;
  priority: number;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
}> = [
  { path: "/", priority: PRIORITY.home, changeFrequency: "daily" },
  { path: "/about", priority: PRIORITY.static, changeFrequency: "monthly" },
  { path: "/contact", priority: PRIORITY.static, changeFrequency: "monthly" },
  { path: "/press", priority: PRIORITY.static, changeFrequency: "monthly" },
  { path: "/c", priority: PRIORITY.category, changeFrequency: "weekly" },
  { path: "/collections", priority: PRIORITY.collection, changeFrequency: "daily" },
  { path: "/stories", priority: PRIORITY.static, changeFrequency: "weekly" },
  { path: "/journal", priority: PRIORITY.static, changeFrequency: "weekly" },
  { path: "/guides", priority: 0.7, changeFrequency: "weekly" },
  { path: "/crafts", priority: 0.7, changeFrequency: "weekly" },
  // The founding-cohort recruitment page. Highest static priority on the
  // site: it is the only surface aimed at the supply side of a marketplace
  // that has no supply yet.
  { path: "/first-hundred", priority: 0.9, changeFrequency: "weekly" },
  { path: "/ambassadors", priority: 0.7, changeFrequency: "monthly" },
  { path: "/sell", priority: PRIORITY.static, changeFrequency: "weekly" },
  { path: "/sell/compliance", priority: PRIORITY.static, changeFrequency: "monthly" },
  { path: "/sell/resources", priority: PRIORITY.static, changeFrequency: "monthly" },
  { path: "/help", priority: PRIORITY.static, changeFrequency: "weekly" },
  { path: "/legal/terms", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/privacy", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/returns", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/cookies", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/seller-agreement", priority: 0.3, changeFrequency: "yearly" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const base = siteInfo.url.replace(/\/$/, "");

  const [productRows, collectionRows, categoryRows, storyRows, regionRows] = await Promise.all([
    db
      .select({
        slug: products.slug,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .where(and(eq(products.status, "published"), isNotNull(products.slug))),
    db
      .select({
        slug: collections.slug,
        updatedAt: collections.updatedAt,
      })
      .from(collections)
      .where(and(isNotNull(collections.publishedAt), lte(collections.publishedAt, now))),
    db
      .select({
        slug: categories.slug,
        updatedAt: categories.updatedAt,
      })
      .from(categories)
      .where(eq(categories.active, true)),
    // Only surface seller stories that the seller has chosen to
    // publish. Sellers can hide their story (storyPublished=false)
    // and the public /sellers/[slug] page returns notFound in that
    // case — leaking them via the sitemap would direct Google at
    // dead URLs.
    db
      .select({
        slug: sellerStories.slug,
        updatedAt: sellerStories.storyUpdatedAt,
      })
      .from(sellerStories)
      .innerJoin(sellers, eq(sellers.id, sellerStories.sellerId))
      .where(and(isNotNull(sellerStories.slug), eq(sellers.storyPublished, true))),
    loadPublishedRegions(),
  ]);

  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((r) => ({
    url: `${base}${r.path}`,
    lastModified: now,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));

  // Destination landing pages — the shipping-qualified long tail ("buy Indian
  // handicrafts in the USA"). High priority: they're the entry point for the
  // queries with actual purchase intent behind them.
  const destinationEntries: MetadataRoute.Sitemap = DESTINATION_GUIDES.map((d) => ({
    url: `${base}/shipping-to/${d.slug}`,
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: PRIORITY.category,
  }));

  // Only live categories are browsable; the rest redirect to /c, so keep them
  // out of the sitemap.
  const categoryEntries: MetadataRoute.Sitemap = categoryRows
    .filter((c) => isLiveCategory(c.slug))
    .map((c) => ({
      url: `${base}/c/${c.slug}`,
      lastModified: c.updatedAt,
      changeFrequency: "daily",
      priority: PRIORITY.category,
    }));

  const collectionEntries: MetadataRoute.Sitemap = collectionRows.map((c) => ({
    url: `${base}/collections/${c.slug}`,
    lastModified: c.updatedAt,
    changeFrequency: "weekly",
    priority: PRIORITY.collection,
  }));

  const productEntries: MetadataRoute.Sitemap = productRows
    .filter((p) => p.slug)
    .map((p) => ({
      url: `${base}/products/${p.slug}`,
      lastModified: p.updatedAt,
      changeFrequency: "weekly",
      priority: PRIORITY.product,
    }));

  const sellerEntries: MetadataRoute.Sitemap = storyRows.map((s) => ({
    url: `${base}/sellers/${s.slug}`,
    lastModified: s.updatedAt,
    changeFrequency: "monthly",
    priority: PRIORITY.seller,
  }));

  // Guides — static content, so no DB read. lastModified is each guide's
  // updatedAt stamp so Google re-crawls when copy is revised.
  const guideEntries: MetadataRoute.Sitemap = GUIDES.map((g) => ({
    url: `${base}/guides/${g.slug}`,
    lastModified: new Date(g.updatedAt),
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  // Help articles — 20 URLs whose H1 is a buyer's actual question and whose
  // first paragraph is the answer. Only the /help index was listed, so the
  // answers themselves were undiscoverable.
  const helpEntries: MetadataRoute.Sitemap = HELP_ARTICLES.map((a) => ({
    url: `${base}/help/${a.slug}`,
    lastModified: new Date(HELP_CORPUS_REVIEWED),
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  // Only list region pages that clear the thin-content threshold — the rest
  // noindex themselves, so keep them out of the sitemap until they fill up.
  const regionEntries: MetadataRoute.Sitemap = regionRows
    .filter((r) => r.count >= MIN_REGION_PRODUCTS)
    .map((r) => ({
      url: `${base}/crafts/${r.slug}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.6,
    }));

  return [
    ...staticEntries,
    ...destinationEntries,
    ...categoryEntries,
    ...collectionEntries,
    ...productEntries,
    ...sellerEntries,
    ...guideEntries,
    ...helpEntries,
    ...regionEntries,
  ];
}

// Revalidate the sitemap once per hour. Frequent product edits +
// scheduled collection reveals propagate without a manual purge.
export const revalidate = 3600;
