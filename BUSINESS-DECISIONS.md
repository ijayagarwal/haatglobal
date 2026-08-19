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
> Updated: 2026-07-01

---

## 1. Current settings (live today)

### Platform economics

| Lever | Current value | Rationale | Set in |
|---|---|---|---|
| **haat commission** (seller fee) | **8%** of the seller-side INR subtotal, taken at payout; shipping passes through at cost (50% hard cap in code) | Low vs. global marketplaces (15–30%); the "keep more of what you make" pitch | `lib/seller/commission.ts` |
| **FX buffer** | **2%** over mid-market on currency conversion (configurable, max 5%) | Protects against FX swings between price-set and settlement | `FX_BUFFER_BPS` (env) |
| **Seller payout window** (after delivery) | New **T+10 days** · Verified **T+7** · Trade **T+3** | Faster payout rewards proven sellers | `lib/payouts/schedule.ts` |
| **Escrow** | **Kept.** Buyer pays upfront → haat holds → released to the seller after delivery confirmation | Buyer trust ("your money is safe"); seller assurance | decision 2026-06 |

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

### Shipping — calibrated **MOCK** (swaps to real carrier rates when wired)

₹ base + per extra 500g: US 1000+670 · UK 1050+630 · UAE 700+450 ·
Canada 1150+740 · Australia 1550+970 · Singapore 800+500 · DE/FR 1000+640 ·
**India flat ₹100** · Other 1700+1000. Max 30 kg/parcel. — `lib/integrations/logistics/mock.ts`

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
- **Commission rate (8%)** — right level? A differential (e.g. lower for Trade)
  as a retention lever? _Open._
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
