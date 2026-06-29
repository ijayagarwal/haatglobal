# Runbook — Google Search Console (and Bing)

Goal: get haat indexed and ranking, and keep an eye on how Google sees the
site. This is a one-time setup plus a light recurring check. Steps marked
**[you]** happen in a browser / DNS panel and only the site owner can do them;
everything in the code is already wired.

Canonical host: `https://haatglobal.com` (apex, no `www`). All canonicals,
the sitemap, and Organization/WebSite JSON-LD point here.

---

## What's already in the codebase

- `app/robots.ts` → `/robots.txt`, allows crawling, points at the sitemap.
- `app/sitemap.ts` → `/sitemap.xml`: home, categories, collections, every
  published product, seller stories, and all `/guides` articles. Revalidates
  hourly.
- Structured data: Organization + WebSite(SearchAction) site-wide; Product +
  Breadcrumb on product pages; Article + FAQPage + Breadcrumb on guides;
  ItemList on category/collection/guide-index pages.
- Per-page canonicals + OpenGraph; a default OG image at `/opengraph-image`.
- Verification meta tags render from env (`GOOGLE_SITE_VERIFICATION`,
  `BING_SITE_VERIFICATION`) — see below.

---

## 1. Create the property + verify ownership **[you]**

Two ways. **DNS (domain property) is recommended** — it covers `http`/`https`
and every subdomain at once and never breaks on redeploys.

### Option A — DNS domain property (recommended)

1. Go to <https://search.google.com/search-console> → **Add property** →
   **Domain** → enter `haatglobal.com`.
2. Google shows a `TXT` record (`google-site-verification=…`).
3. Add it where `haatglobal.com` DNS is managed (Vercel → the domain's DNS, or
   your registrar): **Type** TXT, **Name/Host** `@`, **Value** the string.
4. Wait for propagation (minutes to an hour), then click **Verify**.

### Option B — HTML tag (URL-prefix property)

1. Add property → **URL prefix** → `https://haatglobal.com`.
2. Choose **HTML tag**. Copy the `content="…"` value.
3. In **Vercel → Project → Settings → Environment Variables**, set
   `GOOGLE_SITE_VERIFICATION` to that value (Production), and redeploy (or just
   hand the token to the dev to set it).
4. Once the homepage shows `<meta name="google-site-verification" …>`, click
   **Verify**.

> Tip: do both — a Domain property for coverage, and you can keep the meta tag
> too. They don't conflict.

---

## 2. Submit the sitemap **[you]**

GSC → **Sitemaps** → enter `sitemap.xml` → **Submit**. It should read
`https://haatglobal.com/sitemap.xml` and report "Success" with the URL count.
Re-check after a day; "Discovered URLs" should match the live count.

## 3. Ask Google to crawl the important pages first **[you]**

Use **URL Inspection** (top search bar) → paste a URL → **Request indexing**.
Prioritise:

- `https://haatglobal.com/`
- `https://haatglobal.com/guides`
- the top 3–5 guide URLs you most want to rank (e.g.
  `/guides/best-platforms-to-sell-globally-from-india`)
- `/c` and your best category pages

Indexing is not instant — days to a couple of weeks is normal for a new site.

## 4. Make the canonical host real (www → apex) **[you]**

In **Vercel → Domains**, ensure `haatglobal.com` is the primary and
`www.haatglobal.com` **redirects** to it (Vercel offers a redirect toggle when
you add the `www` domain). This stops Google splitting ranking signals between
two hostnames.

---

## 5. Monitor (recurring — ~weekly)

- **Pages (Indexing)**: how many URLs are indexed vs. excluded, and why. Chase
  down "Discovered – not indexed" and any "Crawled – not indexed".
- **Enhancements / Rich results**: confirm **FAQ**, **Breadcrumb**, **Product**,
  and **Merchant listings** show up with no errors as Google parses our JSON-LD.
- **Core Web Vitals**: watch LCP / INP / CLS; fix any "Poor" URLs.
- **Performance**: the queries and pages already earning impressions/clicks —
  this tells you which guides are landing and where to write more.
- **Manual actions / Security**: should stay empty. Check after any big change.

Validate any single page's structured data on demand with the
[Rich Results Test](https://search.google.com/test/rich-results) and
[Schema Markup Validator](https://validator.schema.org/).

---

## 6. Bing + IndexNow (optional, low effort)

- **Bing Webmaster Tools** (<https://www.bing.com/webmasters>) can **import the
  property straight from GSC** — fastest path. Or set `BING_SITE_VERIFICATION`
  in Vercel (same as the Google tag) and verify by HTML tag. Submit the same
  sitemap.
- IndexNow (instant URL pings to Bing/Yandex) is a future nice-to-have; skip
  for now.

---

## Recurring cadence

| When | Do |
|---|---|
| After each deploy with new pages | URL-inspect + request indexing for the new URLs |
| Weekly | Skim Pages, Enhancements, Core Web Vitals, Performance |
| Monthly | Review top queries; write/expand guides around what's gaining impressions |

## Troubleshooting

- **Verification fails**: DNS TXT not propagated yet (wait), or the meta tag
  isn't live yet (env not set / not redeployed). Confirm with
  `curl -s https://haatglobal.com/ | grep google-site-verification`.
- **Sitemap "Couldn't fetch"**: confirm `https://haatglobal.com/sitemap.xml`
  returns 200 XML (it does today); retry submit.
- **Pages excluded as "Alternate page with proper canonical"**: usually fine —
  it means filtered/duplicate URLs are correctly canonicalising to the main one.
