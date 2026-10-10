# haat — Business Decisions

A living document for the haat team to **discuss and record business decisions** —
pricing, commission, payouts, categories, payments, and the levers that shape the
marketplace. Engineering follows what's decided here.

**How to use this**

- **§1 Current settings** is the source-of-truth snapshot of every business number
  live in the product today (and where it's set in code).
- **§2 Open decisions** is the discussion queue — add context, debate, decide.
- **§3 Decision log** records what was decided and when, so we don't relitigate.
- When a decision changes a number, update **both** the log **and** the code value
  (the "set in" column tells you where).

Status tags: **Decided** · **Open** · **In progress** · **Revisit by `<date>`**

> Note: the line `Updated: <date>` should be bumped whenever this file changes.
> Updated: 2026-10-10

---

## 1. Current settings (live today)

Most levers below are **editable without a deploy** at `/admin/settings`
(stored in `platform_settings`; the code default applies until an admin saves).

### Platform economics

| Lever | Current value | Rationale | Set in |
|---|---|---|---|
| **Marketplace margin** (buyer price) | Buyers see the **seller's price + 25%**, rounded up to the next rupee. The seller is paid **100% of the price they set** — no commission is deducted. | One honest number for the seller ("you get exactly your price"); haat's revenue is the margin on top | `/admin/settings` → `pricing.markupBps` (default 2500) · `lib/pricing/markup.ts` |
| **Margin changes** | Saving a new margin reprices the whole catalogue (list prices recomputed from seller prices) | Seller prices never move; only the buyer price does | `lib/pricing/reprice.ts` |
| **Legacy orders** | Orders placed **before** the margin model settle at the old terms: FX-converted total less **8%** commission | Honour what sellers agreed to at the time | `lib/orders/settlement.ts` |
| **FX buffer** | **2%** over mid-market on currency conversion (configurable, max 5%) | Protects against FX swings between price-set and settlement | `FX_BUFFER_BPS` (env) |
| **Seller payout window** (after delivery) | New **T+10 days** · Verified **T+7** · Trade **T+3** | Faster payout rewards proven sellers | `lib/payouts/schedule.ts` |
| **Seller payouts** | Escrow releases daily; payouts run in the daily job (09:00 IST). Method: **manual** (admin records the bank UTR at `/admin/payouts`) or **RazorpayX** (automatic) via `PAYOUT_PROVIDER`. Minimum ₹100 per payout | Sellers get paid without anyone remembering to | `/admin/settings` → `payouts` · `app/api/v1/cron/daily` |
| **Shipping, duty, tax** | Collected from the buyer and passed through to the seller in full (sellers book their own couriers, DDP) | Seller is never out of pocket on logistics | `/admin/settings` → `payouts.passThroughLogistics` |
| **Escrow** | **Kept.** Buyer pays upfront → haat holds → released to the seller after delivery confirmation | Buyer trust ("your money is safe"); seller assurance | decision 2026-06 |

**Worked example** (seller price ₹1,000):

| | Normal order | Through an ambassador's link |
|---|---|---|
| Buyer pays (list price) | ₹1,250 | ₹1,250 |
| Seller receives | ₹1,000 | ₹1,000 |
| Ambassador earns | — | ₹150 (15% of the seller's price) |
| haat keeps | ₹250 | ₹100 |

### Ambassadors of haat (affiliate + resale)

| Lever | Current value | Set in |
|---|---|---|
| **Share & earn commission** | **15% of the seller's price** on every piece bought through an ambassador's link (= 12% of the buyer's price), paid out of haat's 25% margin — it can never exceed the margin | `/admin/settings` → `ambassadors.commissionBps` (1500) |
| **Resell at your price** | The ambassador adds their own margin (up to **100%** over the list price) on a resale page; they keep that margin in full **plus** the 15% commission. haat still collects payment, ships, handles customs and returns | `ambassadors.resaleMaxMarginBps` (10000) |
| **Attribution** | Last click wins, for **30 days** from the click; no earnings on an ambassador's own purchases | `ambassadors.cookieDays` |
| **When earnings are paid** | Earnings become payable when the seller's escrow for that order releases (after the return window); refunds reverse them | `lib/ambassadors/lifecycle.ts` |
| **Minimum payout** | ₹1,000 | `ambassadors.minPayoutInrMinor` |
| **Applications** | Reviewed by an admin (auto-approve off) | `ambassadors.autoApprove` |

### Seller tiers

| Tier | Unlocks at |
|---|---|
| New | default — every seller starts here |
| Verified | 5+ successful orders + identity (Aadhaar/PAN) + (GST **or** IEC) |
| Trade | 25+ orders + 4.5★ average + GST **and** IEC |

### FX rates (per ₹1 — hand-maintained mock, refreshed 2026-06-28)

USD 0.0106 (₹94.36) · GBP 0.00802 (₹124.62) · EUR 0.00931 (₹107.39) ·
AED 0.03893 (₹25.69) · CAD 0.01505 (₹66.46) · AUD 0.01534 (₹65.19) ·
SGD 0.01371 (₹72.93) — `lib/fx/rates.ts`

### haat Ads (our team runs sellers' ads)

Sellers request a campaign at `/seller/ads`; haat's ads team plans it, the
seller approves the plan, pays the budget, and the team runs it (Instagram &
Facebook, Google, Pinterest, YouTube, creators, haat's own newsletter and
homepage) and reports spend, views, clicks, orders and sales. Admin queue:
`/admin/ads`.

| Lever | Current value | Set in |
|---|---|---|
| **Team fee** | **10%** of the ad spend | `/admin/settings#ads` → `ads.managementFeeBps` (1000) |
| **haat co-investment** | **0%** — switch on (e.g. 20%) to add haat's own money on top of the seller's budget, the "we grow together" offer | `ads.coInvestBps` |
| **Minimum budget** | ₹5,000 a month | `ads.minMonthlyBudgetInrMinor` |
| **Payment** | Seller pays by UPI / bank transfer after approving the plan; an admin records the UTR. Ads go live when it arrives (admins can launch earlier) | `/admin/ads/[id]` |
| **Cancelling** | Free any time before launch while unpaid; after that the team settles unspent budget (returned or rolled into the next campaign) | seller FAQ |

Each campaign locks the fee and co-investment in force when it was requested.

### Shipping rate card (what checkout charges)

Price per parcel = **first 500 g** + **each extra 500 g or part of it**. Edit at
`/admin/settings/shipping` (CSV export there too); defaults in
`lib/settings/schema.ts`.

| Destination | First 500 g | Each extra 500 g | 1 kg parcel | 2 kg parcel | Delivery (business days) |
|---|---|---|---|---|---|
| United States | ₹1,000 | ₹670 | ₹1,670 | ₹3,010 | 5–9 |
| United Kingdom | ₹1,050 | ₹630 | ₹1,680 | ₹2,940 | 4–8 |
| UAE | ₹700 | ₹450 | ₹1,150 | ₹2,050 | 3–6 |
| Canada | ₹1,150 | ₹740 | ₹1,890 | ₹3,370 | 6–10 |
| Australia | ₹1,550 | ₹970 | ₹2,520 | ₹4,460 | 7–12 |
| Singapore | ₹800 | ₹500 | ₹1,300 | ₹2,300 | 4–7 |
| Germany | ₹1,000 | ₹640 | ₹1,640 | ₹2,920 | 5–9 |
| France | ₹1,000 | ₹640 | ₹1,640 | ₹2,920 | 5–9 |
| India (flat) | ₹100 | ₹0 | ₹100 | ₹100 | 2–5 |
| Rest of world | ₹1,700 | ₹1,000 | ₹2,700 | ₹4,700 | 8–18 |

Max **30 kg** per parcel (heavier → freight quote). Weight is the listing's
shipping weight, rounded up to the gram (a 1.25 ct stone ships as 1 g, inside
the first 500 g). Rates are the calibrated launch card, not live carrier quotes.

### Duties / taxes — **MOCK**, included in the landed price

US 0 (under $800 de-minimis) · UK 20% · UAE 5% · Canada 5% · Australia 10% ·
Singapore 9% · Germany 19% · France 20% · **India 0** + HS-code import duties.
— `lib/integrations/duty/mock.ts`

### Catalogue & payments

| Lever | Current |
|---|---|
| **Live categories** | Textiles · Apparel · Jewellery · Leather & Bags · Art & Craft (others collect demand at `/requests`) — `lib/categories/live.ts` |
| **Display currency** | Localised by location (US→USD, UK→GBP, EU→EUR…); GBP fallback; never auto-INR |
| **International payment** | **PayPal** (default) |
| **India payment** | **Razorpay** (INR — UPI / cards / netbanking) |

---

## 2. Open decisions (discussion queue)

> Add notes under each. Move it to the Decision log once decided.

- **Category expansion** — which categories to add next, and at what demand
  threshold? Driven by `/requests` votes (admin demand dashboard). _Open._
- **Margin level (25%)** — right for every category? Fine jewellery and gems
  may bear less; small textiles more. Per-category margins are a natural next
  step (the repricer already recomputes list prices from seller prices). _Open._
- **haat Ads terms** — is 10% the right team fee? Would a haat co-investment
  (say 20% on top for Founding Hundred sellers) win more sellers than it
  costs, given haat also earns its margin on every extra sale? _Open._
- **Shipping rate card** — the launch card is calibrated, not carrier-quoted.
  Compare against real Xindus/DHL invoices after the first 50 parcels per
  corridor and adjust at `/admin/settings/shipping`. _Open._
- **FX buffer (2%)** — adequate cover, or revisit if FX volatility bites? _Open._
- **Payout speed** — would faster payouts (especially for New sellers) drive
  seller acquisition, and at what working-capital cost? _Open._
- **Payment partnerships** — Razorpay / Stripe / Apple Pay in talks for more
  international options; PayPal stays default until they land. _In progress._
- **Real shipping + duty providers** — today's numbers are mock; swap to the
  real carrier (Xindus/DHL) + duty (Zonos) rates and reconcile the landed-cost
  math. _Open._
- **Promotions / free-shipping thresholds** — none today (brand: no urgency
  tactics). Revisit only if conversion needs it. _Open._

---

## 3. Decision log

> Newest first. One line per decision: date · what · why.

- **2026-10-10 — Launch haat Ads.** Many sellers want ads but have no ad
  account, no card the platforms accept and no time to learn them; haat's ads
  team runs campaigns for them. Seller funds the budget, 10% team fee, terms
  locked per campaign. _Decided._
- **2026-10-10 — Navratri edit.** The storefront goes festive (ribbon,
  homepage hero, `/navratri` with the nine nights and festive shelves) and
  switches itself off when the ninth night ends — 20 Oct 2026, 00:00 IST.
  Built in code; no admin images needed. _Decided._
- **2026-10-10 — Seller price + 25% marketplace margin replaces the 8%
  commission.** Sellers set their price and receive it in full; buyers see it
  plus 25% (rounded up to the rupee). Orders placed before the switch settle at
  the old 8% terms. _Decided._
- **2026-10-10 — Launch "Ambassadors of haat".** 15% of the seller's price per
  sale through an ambassador's link, paid from haat's margin; resellers may add
  up to 100% on top and keep it. Meesho-style resale, but haat collects payment
  and ships. _Decided._
- **2026-10-10 — Payouts run themselves.** Daily job releases escrow and pays
  sellers (manual UTR or RazorpayX); partial refunds pay the seller their kept
  share instead of nothing. _Decided._
- **2026-10-10 — Weights and sizes in the seller's own units** (g, kg, mg, ct,
  oz, lb; cm, mm, in), decimals allowed. Shipping uses the weight rounded up to
  the gram. _Decided._

- **2026-07-01 — Launch with 4 live categories + a `/requests` voting hub.** (Art & Craft added 2026-08-19, bringing the live set to 5.)
  Start small (fabric, clothing, jewellery, bags); gauge demand for the rest via
  upvotes so we expand on real customer pull. _Decided._
- **2026-06 — Keep escrow; strengthen the pitch.** Buyer pays upfront, haat
  holds, seller is paid after delivery. Pitch "your money is safe" to buyers and
  "better margins, go global, secure payouts" to sellers. _Decided._
- **2026-06 — Localise display currency by location** (was: GBP for everyone).
  Better UX, and it enables a valid US/USD Google Shopping feed. GBP fallback;
  never auto-INR. _Decided._
- **2026-06 — Ship to India** at a flat ₹100, in INR, Razorpay-only. _Decided._
- **2026-06 — PayPal is the default international method; India = Razorpay.**
  _Decided._

---

## 4. Add a decision (template)

```
- **YYYY-MM-DD — <short title>.** <what changed + why>. <who decided>. <status>.
```

When a decision changes a live number, also update **§1** and the code value the
"set in" column points to.
