# Release runbook — economics, ambassadors, payouts, filters, haat Ads, Navratri (Oct 2026)

Branch `feat/economics-ambassadors-payouts`. Migrations **0060 → 0064** must be
applied to the production database **before** the new code is deployed —
the new code reads columns those migrations add.

## What changes for people

| Who | Change |
|---|---|
| Buyers | Every listing's price becomes **seller price + 25%** (see the warning below). New filters: how you're buying (single / bulk quotes / wholesale only, minimum order), ready to ship vs made to order, made in (state), price in their own currency. Order pages need sign-in or the link from the order email. |
| Sellers | They receive exactly the price they set — no commission deducted. Weights and sizes take decimals and units (ct, mg, mm…). Payouts run automatically every day. |
| Ambassadors | New programme at `/ambassadors`: 15% of the seller's price per sale through their link, or resale pages at their own price. |
| Admins | Restructured admin with settings (margin, ambassador terms, payouts, shipping rate card, haat Ads terms), payouts queue, ambassadors, seller-ads queue, system health. |
| Sellers (ads) | **haat Ads** at `/seller/ads`: ask haat's ads team to run campaigns for their pieces; approve the plan, pay the budget, follow results. |
| Everyone (festive) | **Navratri edit** until 19 Oct 23:59 IST: a ribbon above the nav, a festive homepage hero and row, and `/navratri`. It switches itself off — no clean-up needed. |

> **Read before deploying — buyer prices rise 25% on existing listings.**
> Migration 0060 treats each listing's current price as the **seller's price**
> (what the seller asked for) and sets the buyer price to that + 25%. That is
> the agreed model ("the seller gets the price they set"), but it means every
> live listing looks 25% dearer to buyers the moment 0060 runs. Tell sellers
> first; any seller who had already padded their price for a fee can lower it
> in their dashboard. The Google Merchant feed picks up the new prices on its
> next fetch.

## Before you start

- [ ] Founder sign-off on the 25% price change above, and the seller notice
      (the seller agreement promises **14 days' notice** of changes — the
      updated agreement is in this release; have legal review the wording).
- [ ] Supabase → Database → Backups: PITR on, and note the current time (the
      restore point if anything goes wrong).
- [ ] Locally: `npm run check && npx vitest run` green.

## 1 — Apply migrations (production database)

```sh
# DIRECT_URL / DATABASE_URL must point at production for this one command.
npm run db:migrate
```

Applies, in order:

| Migration | Does |
|---|---|
| 0060_economics_seller_price | `seller_price_inr` on products + variants, `platform_settings` (+RLS), backfill: seller price = current price, list price = +25% |
| 0061_payout_notifications | notification kinds for payouts |
| 0062_ambassadors_resale_refunds | ambassadors, links, clicks, earnings, payouts (+RLS); `refunded_minor` on escrow holds |
| 0063_product_measurements | decimal dimensions, `weight_value` / `weight_unit` / `dimension_unit` (+ unit checks), backfill as grams + cm |
| 0064_seller_ads | `ad_campaigns` (+RLS), its status/goal enums, notification kind `ad_campaign_update` |

All five were run end-to-end on Postgres (PGlite) with fixtures before release.

Check afterwards (SQL editor):

```sql
-- every priced listing has a seller price, and list = ceil(seller × 1.25) to the rupee
SELECT count(*) FROM products WHERE base_price_inr IS NOT NULL AND seller_price_inr IS NULL;  -- 0
SELECT count(*) FROM products
 WHERE seller_price_inr IS NOT NULL
   AND base_price_inr <> ceil((seller_price_inr::numeric * 12500) / 1000000) * 100;           -- 0
-- weights carried over
SELECT weight_unit, count(*) FROM products GROUP BY 1;
```

## 2 — Environment (Vercel → Settings → Environment Variables)

| Variable | Needed | Value |
|---|---|---|
| `CRON_SECRET` | **Yes** | long random string. Without it the daily job (escrow release, payouts, ambassador earnings) refuses to run in production. |
| `PAYOUT_PROVIDER` | Choose | Leave unset for **manual** payouts: the daily job releases escrow and lists what's due at `/admin/payouts`, where an admin pays by bank transfer and records the UTR (the seller is notified). Set `razorpayx` to have the daily job pay sellers automatically (manual stays available). |
| `RAZORPAYX_ACCOUNT_NUMBER`, `RAZORPAYX_KEY_ID`, `RAZORPAYX_KEY_SECRET`, `RAZORPAYX_WEBHOOK_SECRET` | if `razorpayx` | from the RazorpayX dashboard; the webhook points at `/api/v1/webhooks/razorpayx` — see `docs/runbooks/payment-providers.md`. |
| `ORDER_LINK_SECRET` | Optional | 16+ chars. Signs the key in order-tracking links; defaults to a value derived from the Supabase service-role key. Changing it later breaks links already emailed to guests. |

## 3 — Deploy

Open a PR from the branch, review, merge to `main`; Vercel deploys. The single
daily cron in `vercel.json` (`/api/v1/cron/daily`, 03:30 UTC = 09:00 IST) fits
the Hobby plan.

## 4 — Smoke test (production)

- [ ] A product page shows the +25% price; the seller's listing editor shows
      the seller price and "buyers see ₹X".
- [ ] `/c/<category>` filters: Single pieces, Bulk quotes, Ready to ship,
      Made in, a price band in your currency — counts and chips update.
- [ ] Place a low-value test order; the confirmation opens; the emailed
      tracking link opens in a private window; `/orders/<number>` without the
      link asks you to sign in.
- [ ] `/admin/settings` and `/admin/settings/shipping` load; `/admin/payouts`
      lists holds.
- [ ] Trigger the daily job once:
      `curl -H "Authorization: Bearer $CRON_SECRET" https://haatglobal.com/api/v1/cron/daily`
      → 200 with a JSON summary.
- [ ] `/seller/ads` (as a seller): request a small campaign; it appears in
      `/admin/ads` under "Needs action"; send a plan; the seller sees it and
      can approve.
- [ ] Before 20 Oct 00:00 IST: the Navratri ribbon, homepage hero and
      `/navratri` show. (After that they disappear on their own and
      `/navratri` redirects home.)
- [ ] Apply as an ambassador with a second account, approve in
      `/admin/ambassadors`, share a link, buy through it from a third account:
      a pending earning appears.

## Rollback

- **Code only** (Vercel → Deployments → Promote previous): safe for a short
  window, but the old code doesn't know about seller prices — avoid listing
  edits while rolled back, and roll forward as soon as possible.
- **Data**: restore the PITR point noted above. This also discards any orders
  placed since, so prefer rolling forward with a fix.
