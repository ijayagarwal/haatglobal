# Open questions — Build Spec §22

Plan P6.C098. Founder-owned decisions still outstanding at
MVP exit. Every item documents the current MVP behaviour, the
decision needed, the suggested default, and the deadline by
which the decision affects the launch path.

---

## 1. PA-CB partner for cross-border payouts

**Background**: India has a regulated set of authorised dealers
for cross-border seller settlement (PayPal Xoom, Wise, Pingpong,
Skydo, Cashfree Payments). At MVP we settle seller payouts via
RazorpayX (domestic INR). The cross-border path that turns USD
buyer payments into INR seller payouts via FIRC-issuing
infrastructure is open.

**Current MVP behaviour**: RazorpayX handles the INR leg.
FIRC PDFs are mock-generated with placeholder UTR refs.

**Decision needed**: pick the PA-CB partner. Top three
candidates: Pingpong, Skydo, Cashfree Payments.

**Suggested default**: Pingpong (lowest fees on the < $10k
band; established India seller base; clean API).

**Deadline**: Before the first invite-wave seller hits ₹5L
GMV — likely 4-6 weeks post-launch.

---

## 2. Brand palette darkenings (5 known AA gaps)

**Background**: `docs/a11y-audit.md` C027 found 5 token pairs
under WCAG AA. Proposed darkenings would shift `stone`,
`sage`, `amber`, and the sacred `brass` by ~10%. The brass
tweak touches the GI Tag stamp, which is brand-sacred.

**Current MVP behaviour**: 5 contrast tests `it.skip`'d in
`tests/unit/a11y-contrast.test.ts` with the proposed
darkenings documented inline.

**Decision needed**: approve the palette tweak, request a
different shade, or accept the gaps as known exceptions.

**Suggested default**: approve the darkenings (small visual
shift, fixes AA across the board). Brass darkening is the
most sensitive — the proposal stays in the brass family.

**Deadline**: Before public press / external coverage. AA
non-conformance becomes a brand-risk story once external
auditors run their own scans.

---

## 3. Hindi UI bundle priority

**Background**: i18n infrastructure ships in MVP
(`docs/i18n-audit.md`). The Hindi bundle has not been
written. The plan calls it Phase 1.5; the founder may want
it sooner.

**Current MVP behaviour**: every locale falls back to en.
`hi` is declared but disabled in the picker.

**Decision needed**: confirm Phase 1.5 or accelerate to
Phase 1.4.

**Suggested default**: confirm Phase 1.5. Hindi adds value
mainly on the seller side (sellers are largely India-based),
and the seller-side UI is the smaller string surface
(~400 strings vs ~900 on buyer). A 2-week Hindi-only
mini-phase between launch and Phase 1.5 is a viable middle
path if Hindi-speaking seller signups are bottlenecked.

**Deadline**: First Hindi-speaking seller signup that bounces
during onboarding for language reasons. Tracker query in
BACKLOG.

---

## 4. Live OWASP ZAP scan staging URL

**Background**: P6.C056 documented the static security sweep
in `docs/security-audit.md`. The dynamic ZAP scan needs a
live URL to crawl + attack.

**Current MVP behaviour**: static audit complete; dynamic
scan deferred to "when staging exists".

**Decision needed**: provision a staging environment OR run
ZAP against production read-only paths.

**Suggested default**: spin up a Supabase Free + a Vercel
preview deploy as `staging.haatglobal.com` (low cost, isolated
from prod data). Run ZAP nightly against it.

**Deadline**: Before the first invite-wave widens beyond 50
sellers — at which point real PII flows make a prod-scan
risky.

---

## 5. Sample-order cap policy

**Background**: B2B sample orders are $1 + haat-subsidised
shipping. Per Build Spec §22, the per-buyer cap is open.

**Current MVP behaviour**: hard-coded to 5 samples per
business per 30-day window (`lib/samples/order.ts`).

**Decision needed**: confirm 5/30d, or move to a
GMV-conditional cap (e.g. lift to 10 once the buyer has
placed a real bulk order).

**Suggested default**: keep 5/30d for the closed beta. If
sample → bulk conversion is < 20% after 3 months, tighten
to 3/30d. If conversion is > 40%, lift to unlimited.

**Deadline**: Quarterly review post-launch.

---

## 6. Counterfeit detection threshold

**Background**: `lib/listing/counterfeit-scan.ts` does a
keyword scan against `data/protected-brands.json`. The scan
can be configured to match aggressively (flag every "louis
vuitton" mention even in the description body) or
conservatively (only flag in the title field).

**Current MVP behaviour**: scans title + description body +
search tags. Flagged listings go to `status='review'`.

**Decision needed**: confirm the aggressive default or relax
to title-only.

**Suggested default**: keep aggressive. False positives are
cheap (admin clicks "approve" in `/admin/listings/review`);
false negatives are expensive (brand-rights letters).

**Deadline**: First batch of false-positive admin review
clicks — review-queue ergonomics matter past ~20 listings
per day.

---

## 7. Soft-launch invite scale

**Background**: P6 chunks talk about "500 buyers + 20 sellers"
as the closed-beta target. The actual scale depends on the
founder's GTM choice.

**Current MVP behaviour**: invite-codes infrastructure ships
in P6.C077; no codes minted yet.

**Decision needed**: confirm "500 + 20" or set different
numbers. Decide on the invite tranche cadence (one wave or
rolling).

**Suggested default**: start with 50 buyers + 5 sellers as
wave 1 (week 1), broaden to 200 buyers + 10 sellers wave 2
(week 3), then 500 + 20 wave 3 (week 6). Each wave is a
checkpoint to recover from before the next one.

**Deadline**: Before the v1.0-mvp tag is publicly shared.

---

## 8. Founder availability for support

**Background**: At MVP support is "email Jay". The founder
needs to set expectations for response time + which channels
they're on.

**Current MVP behaviour**: `siteInfo.email = jay@ganges.world`
surfaces across legal pages, footer, and contact form.

**Decision needed**: set + publish the support SLA. Decide
whether the closed beta gets a private Discord / Slack.

**Suggested default**: 24-hour email SLA for buyers + 12-hour
for sellers; private Discord for the first 20 sellers as a
direct line.

**Deadline**: Day 1 of invite-wave-1.

---

## Decision capture

Each decision lands as:

- An update to this file (mark with `[RESOLVED YYYY-MM-DD: …]`)
- A commit message referencing the decision (`chore: resolve
  open-question §22.N — <decision>`)
- Where code-bound: a follow-up chunk in Phase 7 with the
  change

Until resolution, the suggested-default applies.
