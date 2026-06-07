# Production smoke checklist

Plan P6.C097. The post-deploy sweep that gates "tell the
first invite waves the URL exists". Runs against the live
production URL; takes ~30 minutes end-to-end.

## Setup

1. Deploy is green per `docs/runbooks/production-deploy.md`.
2. You're on a fresh device the DB has never seen (fresh
   incognito works).
3. Have a real (not throwaway) email address for the buyer +
   seller signup smoke.

## Surface render — 5 minutes

Open each URL, verify it renders + the network panel shows no
4xx / 5xx:

- [ ] `/`
- [ ] `/c/handwoven-textiles`
- [ ] `/collections`
- [ ] `/search?q=shawl`
- [ ] `/cart` (empty state)
- [ ] `/sellers/<any-published-slug>` (skip if no published
      seller stories yet)
- [ ] `/b2b`
- [ ] `/sell`
- [ ] `/about`
- [ ] `/contact`
- [ ] `/legal/terms`
- [ ] `/legal/privacy`
- [ ] `/legal/returns`
- [ ] `/legal/cookies`
- [ ] `/legal/seller-agreement`
- [ ] `/status` — every integration shows its real provider,
      no flags off

## SEO surface — 2 minutes

- [ ] `/robots.txt` returns + lists `/admin`, `/field-rep`,
      `/api`, `/tokens`, `/_design` as disallowed
- [ ] `/sitemap.xml` returns a valid XML sitemap (validate at
      <https://www.xml-sitemaps.com/validate-xml-sitemap.html>)
- [ ] `/opengraph-image` renders the brand-restrained default
      card

## Buyer flow — 10 minutes

Per `docs/demos/buyer-journey-3min.md` against production:

- [ ] Land on home; hero loads with featured collection (or
      the GI fallback)
- [ ] Search "kashmiri shawl" → results render
- [ ] Click a product → product page loads with GI stamp
      (if certified), tier badge, ERS pill, landed price
- [ ] Save the product to wishlist (creates account if not
      logged in)
- [ ] Add to cart → cart drawer opens
- [ ] Proceed to checkout → address form + payment + summary
- [ ] Complete payment (Razorpay test card: `4111 1111 1111 1111`,
      any future expiry, CVV `123`)
- [ ] Land on `/orders/HAT-2026-XXXXXX` confirmation
- [ ] Order confirmation email lands in inbox (real Resend)
- [ ] `/account/orders` shows the order
- [ ] `/account/wishlist` shows the saved product

## Seller flow — 8 minutes

Per `docs/demos/seller-journey-3min.md`:

- [ ] `/sell` → "Start your shop" → `/seller/signup/account`
- [ ] Complete signup with email + password
- [ ] Welcome email lands (real Resend)
- [ ] Step 2 — business basics, submit
- [ ] Step 3 — Aadhaar OTP. **In prod mode** (`KYC_PROVIDER`
      still mocked at MVP), OTP code `123456` works. When the
      real provider lights up, this step needs a real phone.
- [ ] Step 4 — skip GST/IEC
- [ ] Step 5 — bank penny-drop (mocked → name match)
- [ ] Complete page → dashboard
- [ ] Add listing → Quick path → photos → describe → AI
      generates in < 60s → publish
- [ ] Public product page renders at `/products/<slug>`
- [ ] Homepage "Just landed" includes the new product

## B2B flow — 5 minutes

Per `docs/demos/b2b-journey-3min.md`:

- [ ] `/b2b/register` → fill business → email verify
- [ ] Onboarding wizard → save
- [ ] Submit an RFQ
- [ ] Wait 60s, check `/b2b/rfq/[id]/quotes` — at least one
      trade-tier seller's RFQ-invite email landed; quotes may
      take longer in real life
- [ ] Sample order — $1 charge succeeds against test card

## Webhooks — 3 minutes

- [ ] Razorpay test order → webhook arrives → order status
      flips to `paid` (visible in `/admin/orders`)
- [ ] Trigger a mock logistics tracking event via the
      provider's test tool → shipment status updates in
      `/orders/<num>`

## Observability — 3 minutes

- [ ] Sentry receives a test event (use the Sentry → Issues →
      "Send test event" button from the project settings)
- [ ] Langfuse trace appears for the AI Listing Creator call
      from the seller smoke
- [ ] Daily war-room email cron runnable:
      `curl -X POST https://www.ganges.world/api/v1/cron/war-room-email -H "Authorization: Bearer $CRON_SECRET"`
      → returns `{ok: true, sent: 1, date: "…"}`

## Performance — 3 minutes

```sh
npm run lighthouse
```

Runs against the live URL. Asserts `docs/perf-budgets.md`
thresholds (perf ≥90, a11y ≥95, LCP ≤2.5s, FCP ≤1.5s, CLS
≤0.10). If any threshold fails, do not publicise the URL —
either roll back to a prior deploy or fix forward.

## A11y — 2 minutes

- [ ] Keyboard nav `/` → `/products/<slug>` → `/cart` →
      `/checkout` works end-to-end without a focus trap
- [ ] Skip-to-content link appears on first Tab
- [ ] VoiceOver / NVDA quick read of the home page (manual)

## Sign-off

The smoke is the gate to invite-wave-1. The founder records
sign-off in the `v1.0-mvp` tag commit message + post-mortem any
fails.
