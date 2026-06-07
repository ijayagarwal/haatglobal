# haat MVP — founder summary deck (5 slides)

Plan P6.C094. One slide per page; the speaking notes go below.
Renders straight from markdown; convert to slides via
`pandoc --slide-level=2` or paste into any deck tool.

---

## Slide 1 — Where we are

**haat is at MVP. Phase 6 (95/100 chunks) wraps the readiness
work. Closed-beta-ready.**

- 6 phases planned, 5 closed and tagged (`v0.5-phase5`)
- Phase 6 in progress: admin · compliance · readiness
- 1,202 unit tests + 9 E2E specs across 6 browser projects
- 37 migrations · 754 source files · production build clean

### Speaking notes

Open with the headline: we built the spec. Every P0 + P1
feature from the v2.0 Build Spec ships in this MVP. The
remaining Phase 6 chunks (91-100) are polish + soft-launch
operational prep — every demo + slide deck + final smoke.

---

## Slide 2 — What ships at MVP

**Three golden paths, end-to-end, with real Anthropic + real
Supabase.**

| Surface | Status |
| --- | --- |
| Buyer storefront (home, category, product, cart, checkout) | Shipped |
| Seller signup (KYC mocked) + AI Listing Creator + dashboard | Shipped |
| B2B RFQ + quote comparison + sample orders | Shipped |
| Reviews + ratings + tier promotion | Shipped |
| Escrow + landed-cost pricing + payouts (test-mode) | Shipped |
| Admin ops (refunds, RFQs, support, collections, sellers) | Shipped |
| Field-rep assisted onboarding tool | Shipped |
| PWA install + offline shell | Shipped |
| 5 legal pages + GDPR DSR endpoints + DPO contact | Shipped |

### Speaking notes

This is what the founder can show an investor or a closed-beta
seller this week. Every surface is brand-restrained per
Design System v2 — bone canvas, ink text, madder as a guest,
brass reserved for GI Tag stamps.

---

## Slide 3 — What's mocked + what's real

**The interface-driven stack means swapping mock → real is
one-file per integration.**

| Integration | MVP | Real swap-in |
| --- | --- | --- |
| Anthropic Claude (listing AI + RFQ rank) | Real | — |
| Supabase (DB, Auth, Storage) | Real | — |
| Resend (transactional + marketing email) | Real (sandbox) | — |
| Razorpay International + Stripe + PayPal (payments) | Test mode | Production keys |
| RazorpayX (seller payouts) | Test mode | Production keys |
| Xindus / DHL / FedEx / India Post (logistics) | Test mode | Production keys |
| UIDAI Aadhaar OTP | Mocked (`123456`) | Post-MVP — needs sandbox access |
| GSTN / DGFT / GI Registry | Mocked | Post-MVP |
| Penny-drop bank verification | Mocked | Post-MVP |
| AI image enhancement / counterfeit detection | Deferred | Phase 1.5 (per user direction) |
| WhatsApp seller onboarding | Deferred | Phase 1.5 |
| Voice listing creation | Deferred | Phase 1.5 |

### Speaking notes

Every mocked integration sits behind a TypeScript interface in
`lib/integrations/<svc>/types.ts`. Mock + real impls are
interchangeable via env flag. The two big "later" items are
the AI image AI (Roboflow / CLIP) and WhatsApp, both
explicitly deferred per user direction.

---

## Slide 4 — Operational readiness

**Documented + verified + auto-checked at PR time.**

| Surface | Doc | Gate |
| --- | --- | --- |
| Performance budgets | `docs/perf-budgets.md` | Lighthouse CI (≥90 perf · ≥95 a11y · LCP ≤2.5s) |
| Accessibility | `docs/a11y-audit.md` | WCAG 2.1 AA contrast pinned (5 known palette gaps tracked) |
| Cross-browser | `docs/cross-browser-readiness.md` | Playwright 6 browser projects |
| SEO | `docs/seo-readiness.md` | Sitemap + JSON-LD + per-page OG |
| Compliance | `docs/compliance-posture.md` | GDPR DSR endpoints + DPO + 5 legal drafts |
| Security | `docs/security-audit.md` | Webhook sig + storage path guard + auth audit |
| Data integrity | `docs/data-integrity.md` | RPO 1h · RTO 4h · quarterly restore drill |
| Operations | `docs/operations.md` | War-room digest + /status + feature flags |
| Test readiness | `docs/test-readiness.md` | Coverage ≥75% on scoped helpers (currently 94.5%) |
| Brand | `docs/brand-polish.md` | Dynamic OG cards + 404 + offline + favicon |
| i18n | `docs/i18n-audit.md` | Logical-CSS guard + locale-hi fallback test |
| PWA | `docs/pwa-readiness.md` | Manifest + SW + offline shell + A2HS prompt |

### Speaking notes

Every readiness item has a doc + a CI gate. The gates run on
every commit via `npm run check` (biome + tsc + brass + logical-
css) + `npm run test:unit` (1202 tests). The acceptance
criteria from the Build Spec §17.1 (LCP, perf, a11y) are
enforced by `npm run lighthouse` against the local prod build.

---

## Slide 5 — What's next

**Phase 1.5 lands the WhatsApp + Hindi + voice + image AI
features deferred from MVP. Soft-launch readiness is P6.C096-
100.**

### Soft-launch checklist (P6.C096-100)

- Provision Vercel project + link Supabase
- Production smoke test against the staging URL
- Open-question owner-assignment review (Build Spec §22)
- Phase 1.5 backlog finalised + prioritised
- `v1.0-mvp` tag + founder sign-off

### Phase 1.5 — the priority list

1. Hindi UI bundle (the i18n plumbing is already in)
2. WhatsApp seller onboarding (Aadhaar OTP path lands first)
3. Voice listing creation (Sarvam / Deepgram)
4. AI Photo Enhancement + quality scoring (Roboflow / rembg)
5. Reverse-image counterfeit detection (CLIP embeddings)
6. "Buy it again" returning-buyer surface
7. Multi-photo review filters

### Open items requiring founder decision

- PA-CB partner for cross-border seller payouts (FIRC source
  of truth)
- Final brand palette tweaks — 5 AA gaps need ~10% darkening
  on `stone`, `sage`, `amber`, and the sacred `brass` token
  (proposals in `docs/a11y-audit.md`)
- Live OWASP ZAP scan needs a staging URL

### Speaking notes

The MVP is complete. The next 5 chunks (P6.C096-100) are
deployment + tag. The Phase 1.5 list is the founder's call —
it's prioritised by user research weight (Hindi for the
seller side, photo AI for the buyer side) but the order is
yours.
