# Demo script — B2B journey (3 min)

Plan P6.C093. Recording target: 3 minutes ± 15 seconds.

## Setup before recording

1. Fresh incognito Chrome, viewport 1440×900.
2. Local prod build running: `npm run build && npm run start`.
3. Seeded DB with 5 trade-tier sellers across two categories
   (handwoven textiles + heritage home). Run
   `npm run db:seed:phase5`.
4. Have a B2B buyer email handle ready.
5. Have the company registration number from a US business
   pre-staged (the EIN format is fine for the demo).

## Beat sheet

### 0:00 — B2B marketing (15s)

- Open `/b2b`.
- Quick scroll: indigo accent strip, "RFQ in under 5 minutes",
  three use-cases (importer, boutique chain, designer studio),
  trust signals.
- Click "Register your business".

### 0:15 — B2B registration (25s)

- Land on `/business/register`.
- Fill: legal business name, country (US), EIN, business
  email.
- Submit → email-verification step. Click the dev preview link
  in the dev email tab.
- Verified → onboarding wizard.

### 0:40 — Sourcing interests (15s)

- Wizard: pick 3 categories (textiles, home, spice).
- Typical quantity band: large.
- Target markets: US + EU.
- Submit → `/b2b` dashboard.

### 0:55 — Submit an RFQ (45s)

- Click "Submit an RFQ".
- Section 1 (What you need):
  - Category: Handwoven Textiles
  - Specs: "Custom dish towels, indigo block-printed, OEKO-TEX
    certified. 60×40 cm."
  - Material chips: Cotton + Linen blends
  - Reference image: drag one from the desktop
- Section 2 (How much, by when):
  - Quantity: 5000
  - Target unit price: $4.50
  - Deadline: 8 weeks out
  - Destination: US
- Section 3 (Requirements):
  - Certifications: OEKO-TEX + Organic
  - Payment terms: 30/70 split
  - Sample requested: yes
- Submit → confirmation page with "We're matching this with
  trade-tier sellers right now". Right-rail "What happens next"
  card.

### 1:40 — Quote comparison (50s)

- Wait ~30s in the background, then refresh `/b2b/rfq/[id]/quotes`.
- 5 quote cards in a 3-column grid (responsive). One has the
  "Best match" indigo ribbon — Claude semantic re-rank.
- Filters across the top: All / Has samples / Meets all certs
  / Within target price.
- Click "Has samples" → 3 cards remain.
- Click "Meets all certs" → 2 cards remain.
- Click the best-match card → expand to full row with seller's
  factory photos, prior export history, attached docs, notes.
- Click "View full quote" on a non-best-match → compare side
  by side.

### 2:30 — Sample order (20s)

- Click "Request sample" on the best-match quote.
- Sample order flow: $1 sample order, haat-subsidised DHL
  Express, 7-day delivery promise.
- Address auto-pulls from the B2B profile.
- Confirm order → sample order created at `/orders/<num>` with
  `is_sample=true` tag.

### 2:50 — Dashboard wrap (10s)

- Back to `/b2b`. Dashboard shows:
  - Outgoing RFQs: 1 (the one just submitted, status awarded)
  - Received quotes: 5
  - Sample orders: 1
  - Contracts: 0 (will land once the buyer accepts a quote +
    e-signs)
- Cut.

### 3:00 — End frame

## What to point at if asked

- "How did the AI pick the best match?" — hybrid: rule-based
  filter (trade tier, category match, cert match, ships to
  destination) → Claude semantic re-rank on specs alignment.
  Reasoning visible on the expanded card.
- "What's the next step after sample?" — auto-conversion nudge
  emails at day 7 + day 14 post-delivery; if the buyer accepts
  a quote, contract template generates + both parties e-sign
  (typed signature + timestamp + IP).
- "What's mocked here?" — the matcher is real; quote
  submission is real; the e-sign + DocuSign integration is
  mocked at MVP (real DocuSign post-launch).
- "Sample order subsidy?" — haat eats the DHL Express cost +
  the seller's $1 charge; per-buyer cap is 5 sample orders
  per 30 days.
