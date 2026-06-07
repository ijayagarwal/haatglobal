# Demo script — Buyer journey (3 min)

Plan P6.C091. Recording target: 3 minutes ± 15 seconds.

## Setup before recording

1. Fresh Chrome window in incognito, viewport 1440×900.
2. Local prod build running: `npm run build && npm run start`.
3. Seeded DB with at least one published collection (Diwali
   Edit), 4 GI-certified products, 8 just-landed products,
   6 published seller stories. Run `npm run db:seed:phase5` if
   the DB is empty.
4. Throttle DevTools network to "Fast 4G" so the LCP +
   skeleton shells are visible.
5. Voice-over off; this is a screen-only capture.

## Beat sheet

### 0:00 — Home (20s)

- Land on `/`. The featured-collection hero loads with the
  brass dot mark + the kicker + a Fraunces headline.
- Slow scroll past the GI Treasures row (point out the brass
  stamp on the GI products), the Just Landed row, the artisan
  strip at the bottom.
- Brief stop at the "Why haat?" three-pillar block — every
  seller verified, one price all-included, made in India by
  hand.

### 0:20 — Search + browse (35s)

- Click the search icon in the nav. The command-palette opens.
- Type "kashmiri shawl" → results page loads with the same
  3-column editorial grid.
- Hover one card to surface the WishlistButton — click to save.
- Toast confirms "Saved to your wishlist".
- Click the card to enter the product page.

### 0:55 — Product page (45s)

- The product detail page loads with the gallery on the left
  (priority image), purchase column sticky on the right.
- Point out:
  - GI Tag stamp inline next to the seller line (brass border,
    brass uppercase text)
  - Tier badge ("Verified" sage outline)
  - Export Readiness Score pill
  - "Shipping & duties included" sage pill above the price
  - Landed price in USD (changed from INR by the country
    detection + currency picker)
- Scroll down past the artisan card (40/60 split, "Read full
  story" link), the related products row, the review section.
- Show the breadcrumb trail at the top (Home / Handwoven
  Textiles / This piece).

### 1:40 — Cart + checkout (45s)

- Click "Bring this home". The cart drawer slides in.
- Click "Checkout".
- Address form pre-fills (autocomplete demo). Country = US,
  shipping carrier rendered as a card list, payment block
  shows wallets (Apple Pay, Google Pay, PayPal) + card form.
- Point out the right-column landed-cost summary: subtotal,
  shipping, duty, tax, total — all in USD.
- Click "Pay $X.XX securely" (mock payment, 3s simulated
  confirm).
- Land on `/orders/HAT-2026-XXXXXX` confirmation page.
  Fraunces "Thank you, …" headline, tracking placeholder,
  artisan card.

### 2:25 — Account + wishlist (20s)

- Navigate to `/account/wishlist`. The saved piece from earlier
  is there.
- Navigate to `/account/orders`. The fresh order is at the top
  with a status pill.

### 2:45 — Status + offline (15s)

- Open `/status` in a new tab. Show the operational snapshot —
  all systems green, integrations on mock, no flags off.
- DevTools → Network → Offline. Reload. The /offline page
  renders with the brand-voice "The haat is waiting for you
  to reconnect." copy.

### 3:00 — End frame

- Cut on the offline page or the wordmark at the top of the
  homepage. No fade.

## What to point at if asked

- "Why does the price differ from the listed INR?" — landed-
  cost calculator hits the destination country + adds shipping
  + duty + tax, all included in the headline.
- "Why brass on the GI stamps?" — brand non-negotiable;
  reserved for that one usage so the mark stays meaningful.
- "What's mocked?" — payment provider (test mode), logistics
  rates (Xindus/DHL/FedEx mocked), KYC (Aadhaar OTP code is
  always "123456" in dev). Everything else is real.
