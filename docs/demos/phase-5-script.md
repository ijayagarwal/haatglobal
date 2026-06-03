# Phase 5 demo script — B2B + trust + reviews

Plan reference: P5.C099. The Build Spec calls for a 90-second
screen recording of the B2B golden path. This file is the
*script* the recording follows — anyone with a working
`npm run dev` can play it back end-to-end on their own machine.

Total time at a brisk pace: ~3 minutes.

## Setup (run once)

```sh
cp .env.example .env.local        # fill the [NOW] block
npm install
npm run db:migrate
npm run db:seed:phase2            # 3 sellers + 12 published products
npm run db:seed:phase5            # 5 B2B buyers + 3 historical RFQs
npm run dev                       # http://localhost:3000
```

The `db:seed:phase5` script seeds:
- **David Whitaker** (US, Brooklyn Studio Sourcing) — open RFQ
  for 5,000 cotton dish towels with **2 submitted quotes** ready
  for side-by-side comparison.
- **Klaus Müller** (DE, Müller Haus) — open RFQ for 2,000 brass
  diyas with **1 submitted quote** for the early-arrival demo.
- **Sarah Lockwood** (GB, Lockwood & Co.) — **awarded** RFQ for
  1,200 khadi scarves with a contract, signed payment plan (30%
  deposit confirmed), and 2 production milestones reached.
- Two other buyer accounts (Khalid in AE, Lin in SG) seeded but
  without RFQs — useful for the "buyer registration" demo.

`AI_PROVIDER=mock` is the default; the matcher's pre-AI
deterministic ranker is enough for the demo without a live
Anthropic key.

## Act 1 — B2B buyer journey (0:00 – 1:00)

1. Land on `/business/register`. Pitch page + sign-up form
   render. (5s)
2. Hop sideways to `/b2b/dashboard` while signed in as David
   (the seed user). Four-card overview: outgoing RFQs, received
   quotes, sample orders, contracts. (10s)
3. Open `/b2b/rfq/new`. Four-section form: what you need,
   how much by when, requirements (certifications + payment
   terms), destination. (15s)
4. From the dashboard, open David's seeded open RFQ →
   `/b2b/rfq/<rfqId>/quotes`. **Two cards side-by-side**, the
   higher-scored one wearing the indigo "Best match" ribbon.
   Toggle the sort dropdown to "Lowest price"; the order
   re-shuffles. Click a card's "View full quote" → Sheet slides
   in from the right with the seller's notes, attachments, the
   cert breakdown, and three CTAs (Accept · Counter · $1
   sample). (20s)
5. Click "Accept quote" → typed-signature form. Sign as "David
   Whitaker", submit. Buyer redirects to the new contract page
   at `/b2b/rfq/<rfqId>/contract`. The page now shows: deal
   terms, per-payment-term clauses (30/70 split with the dollar
   math), buyer + seller signature blocks (seller pending),
   payment plan (escrow for sub-$10K), and the production
   timeline (empty until the seller posts a milestone). (10s)

## Act 2 — Seller side of the same deal (1:00 – 2:00)

1. Switch session to **priya@seed.haat.local** (the trade-tier
   seller). Open `/seller/rfqs`. Sarah Lockwood's RFQ shows as
   "Won" with a green pill (because the seed marks it accepted
   for her). (5s)
2. Open `/seller/contracts`. Sarah's awarded contract sits at
   the top — "Unsigned" amber chip + "Next up: QC pass" hint.
   (10s)
3. Open the contract detail at `/seller/contracts/<contractId>`.
   Three slabs:
   - **Deal terms** + per-payment-term clauses
   - **Signatures** — buyer's signature on file, seller's slot
     has the inline form. Sign as "Priya Sharma". (10s)
   - **Payment** — read view shows the 30/70 split, deposit
     confirmed (sage), final pending.
   - **Production** — two milestones already posted
     (raw_materials, in_production). Open the form below; pick
     "QC pass", attach a photo URL + a note. Submit. The
     timeline updates. (15s)
4. Hop to `/seller/contracts`. Sarah's row is now "Signed" + 3/6
   milestones. (5s)
5. Open `/seller/analytics`. Switch the date-range chip to
   30d. Tile grid shows orders + GMV + on-time + RFQ win rate
   (trade-tier only). Click a product row → drill-down funnel.
   (15s)

## Act 3 — Buyer-side trust signals (2:00 – 2:45)

1. Open `/` as a guest. Brand wordmark + GI Treasures grid +
   editorial restraint, no urgency tactics anywhere. (5s)
2. Open any seeded product (e.g. the Banarasi silk wrap).
   Right-rail purchase column shows the **tier badge** (sage
   "haat verified" pill), the **brass GI Tag** (click → small
   popover with the "Open on the GI Registry →" deep link), and
   the **ERS pill** with breakdown. (15s)
3. Scroll to the artisan card. The small **sage freshness dot**
   sits next to the tier when the seller's story was updated in
   the last 90 days. (5s)
4. Scroll to the reviews section. Each review carries the
   **sage "Verified purchase" pill with ✓**. The aggregate
   stars block + per-star distribution bars render with real
   counts. (10s)
5. Open `/sellers/<storySlug>` → public artisan page. The
   TrustStrip pulls live aggregates from the seller row (orders
   fulfilled, average rating, on-time delivery rate). (10s)

## Act 4 — Notifications + Help (2:45 – 3:00)

1. Switch session back to Priya (seller). The bell in the
   top-right nav carries an unread badge (the seed leaves
   her an unread "quote accepted" notification). Click → drop-
   down shows the row. Click the row → it marks read and
   navigates to `/seller/contracts/<contractId>`. (8s)
2. Open `/help`. Search "RFQ" — the corpus matches return,
   ranked by title hit. Click the top article. Scroll the
   "Open a ticket" footer → `/help/contact`. Type a question;
   "Check the library first" runs Claude over the corpus and
   surfaces matching articles before the user submits. (7s)

## What this demo proves

- B2B buyer can find sellers, compare quotes, sign a contract,
  track production — without leaving haat.
- Trust system is honest: tier + ERS + freshness + verified
  purchase all compute from real data, none are spoofable.
- Notifications + help desk close the operational loop.

When you record this for the soft-launch stakeholders, target
1080p, ~3 minutes; voice-over the act transitions, keep the
demo machine's clock visible (sellers care about response
times). Save the file at `docs/demos/phase-5.mp4`.
