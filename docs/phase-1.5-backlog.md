# Phase 1.5 backlog — prioritised

Plan P6.C099. The work items the MVP intentionally deferred,
in the order they should ship after launch. Each item has a
size estimate, dependencies, and the user-research signal
that promotes or demotes it.

---

## Tier 1 — first 6 weeks post-launch

### 1. Hindi UI bundle

**Why first**: the seller side is largely India-based; English-
only signup is the highest-friction MVP gap.

**Scope**:
- `lib/i18n/bundles/hi.ts` — ~1,330 strings (the count
  `npm run check:i18n` returns at MVP)
- Locale picker enabled state for `hi`
- `dir="ltr"` confirmation across surfaces
- QA pass for German-length overflow at Hindi-length norms
- Currency formatting: INR + en-IN locale already correct

**Size**: 2 weeks (1 week translation, 1 week UI overflow QA)

**Dependencies**: none — infrastructure ready

**Promotes if**: Hindi-speaking sellers bounce during
onboarding > 15% of the time

---

### 2. WhatsApp seller onboarding

**Why second**: spec §6 names WhatsApp as the lowest-friction
seller entry. India's seller base lives in WhatsApp.

**Scope**:
- AiSensy integration (`lib/integrations/whatsapp/`)
- Inbound message → state-machine flow that mirrors the
  5-step web signup
- Aadhaar OTP still routes to the seller's phone (hard rule
  from AGENTS.md item 9 carries over)
- Voice notes accepted for the business-basics step
  (transcription via Sarvam — depends on Tier 1 item 3)

**Size**: 3 weeks (mostly the state machine + the AiSensy
quirks)

**Dependencies**: Sarvam integration for voice

---

### 3. Voice listing creation

**Why third**: enables the WhatsApp seller path + serves
Hindi-speaking sellers who type slowly in English.

**Scope**:
- Sarvam (Hindi) or Deepgram (English) for transcription
- Wire into the AI Listing Creator "describe" step as an
  alternative input
- Provider abstraction so we can swap

**Size**: 1.5 weeks

**Dependencies**: choose Sarvam or Deepgram (open question)

---

## Tier 2 — weeks 7-16 post-launch

### 4. AI Photo Enhancement + quality scoring

**Why deferred to Tier 2**: shipped to MVP without it because
sellers can take adequate photos with the buyer-facing minimum
("photo doesn't crash the page"). Quality scoring is a
nice-to-have for the seller dashboard.

**Scope**:
- Roboflow or rembg for background removal
- CLIP embeddings for similarity scoring (also unlocks Tier 2
  item 5)
- Per-photo quality score → seller dashboard "photo health"
  tile

**Size**: 2.5 weeks

**Dependencies**: storage budget (CLIP embeddings need
pgvector capacity)

---

### 5. Reverse-image counterfeit detection

**Why deferred**: keyword scan covers 80% of cases at MVP. CLIP
embedding scan catches the long tail.

**Scope**:
- CLIP embed every product photo on publish
- Match against a vector index of known counterfeit photos
  (sourced from brand-rights orgs, e.g. INTA)
- Flag matches into the admin review queue

**Size**: 3 weeks

**Dependencies**: Tier 2 item 4 (shared CLIP infra)

---

### 6. Multi-photo review filters

**Why deferred**: Etsy-shape filter chips work without
multi-photo distinction at small review counts.

**Scope**:
- "With photos", "With video", "Most helpful" filter chips
  on the product review section
- Existing chip primitives reusable from
  `components/buyer/product/ReviewSection.tsx`

**Size**: 3 days

**Dependencies**: none

---

### 7. "Buy it again" returning-buyer surface

**Why deferred**: needs 60d of order history to be useful.

**Scope**:
- New section on `/account` and the buyer home for
  authenticated returning buyers
- Powered by the existing `view_history` + `orders` tables

**Size**: 4 days

**Dependencies**: 60d post-launch data accumulation

---

## Tier 3 — months 4-6 post-launch

### 8. Native mobile apps

Per Build Spec §6 Phase 2. React Native or Capacitor wrap of
the PWA, depending on App Store / Play Store policy edge cases.

### 9. AI Price Intelligence / Demand Forecasting

Seller-dashboard surface that recommends price tweaks based on
recent conversion + competitor pricing. Needs ~6 months of
order data.

### 10. Live commerce / Factory Audit / Proxy Shopping / Subscription boxes

All spec §6 Phase 2/3 items. Re-evaluate based on actual
buyer behaviour after Tier 1 + 2 ship.

---

## How this list gets re-prioritised

- Weekly: founder reviews the war-room digest + the BACKLOG
  delta. Anything that landed in the digest's "what's stuck"
  column for 3+ days gets promoted.
- Monthly: tier reshuffle based on user-research signal
  (signup bounce, conversion, support inbox themes).
- Per soft-launch wave: every cap / threshold from
  `docs/open-questions.md` revisited.

## Out of scope — explicit no's

Items the founder has explicitly said "not now" to. These
exist so future engineers don't reinvent the conversation:

- Real-time chat between buyer + seller (Etsy model). Not at
  MVP scale — the support queue is the channel.
- Loyalty / points program. Not aligned with editorial-
  restraint brand voice.
- Influencer / affiliate links. Same brand reason.
- Subscription "haat plus" plan. Not while every transaction
  is single-order.
