# Compliance posture — Plan P6.C051-055

Captures haat's data-protection + consumer-protection posture at
the close of Phase 6 chunks C051-055. Every legal page on the
site carries a "Draft — under legal review" notice; counsel review
is the gate to public launch.

## Legal pages

| Page | Route | Purpose |
| --- | --- | --- |
| Terms of Use | `/legal/terms` | Buyer agreement with `legalNameLong` |
| Privacy Policy | `/legal/privacy` | What we collect, how we use it, retention |
| Returns Policy | `/legal/returns` | Buyer protection, tiered refund flow |
| Cookies | `/legal/cookies` | The four cookie categories + how to revoke consent |
| Seller Agreement | `/legal/seller-agreement` | Seller obligations, commission, fulfillment |

All five pages render under `app/(storefront)/legal/layout.tsx`
which exposes them in a sibling-nav footer band.

## Consent

`components/shared/CookieConsentBanner.tsx` renders when no
`haat_consent` cookie is set. Three explicit CTAs:

- **Accept all** — necessary + analytics + marketing
- **Reject** — necessary only (the GDPR-compliant default)
- **Customise** → individual toggles for analytics + marketing

`Necessary` is always on (session, cart, currency). The banner
positioning was migrated from physical `left-4 right-4` to
logical `start-4 end-4` in this stretch.

GDPR (EU) and DPDP (India) both treat the configuration as the
record of consent. The cookie value records preset + per-category
choices + the timestamp.

## Data Subject Rights

| Right | Endpoint | Method | Notes |
| --- | --- | --- | --- |
| Access / portability (GDPR Art. 15, DPDP §11) | `/api/v1/me/export` | GET | Streams JSON snapshot of the caller's data. Auth-gated. |
| Erasure (GDPR Art. 17, DPDP §12) | `/api/v1/me/delete-request` | POST | Self-service. Confirms with `{confirm: true}`; soft-deletes user immediately + schedules 90-day hard purge. |

Sellers cannot self-delete because of open payout + tax
obligations; the endpoint returns `409 seller_account` and
routes them to support. Buyers with in-transit orders are
blocked until delivery (`409 open_orders`).

Every self-deletion writes a `user.self_delete` row to
`audit_logs` with the 90-day purge target. The hard-purge cron
itself is BACKLOG.

## Data Protection Officer

Per DPDP §10 and GDPR Art. 37, a reachable DPO is exposed in the
footer (`components/shared/Footer.tsx`). Mailto link to
`siteInfo.dpo.email`; the post-launch decision on a formal DPO
appointment is BACKLOG.

## Tax / financial compliance

| Item | Status |
| --- | --- |
| GST TCS deduction (1%) | `lib/tax/tcs.ts` — deducted on every seller-bearing line item |
| Monthly GSTR-8 CSV export | `/admin/tax` |
| FEMA-ready bank flag | `sellers.bankFemaReady` |
| AD code on file | `sellers.adCode` |
| LUT (Letter of Undertaking) | `sellers.gstLutOnFile` |

The PA-CB partner decision (Spec §22) is still open. Until then
FIRC PDFs are mock-generated; this is BACKLOG.

## Known gaps + tracked work

- Counsel review of all five legal drafts before public launch
- Hard-purge cron for soft-deleted users + sellers (`deletedAt`
  + 90 days)
- Rate-limit on `/api/v1/me/export` (currently relies on
  audit-log inspection) — needs Redis
- Cookie consent translations for `hi` + `ar` arrive with the
  Phase 1.5 / Phase 2 bundle work
- DSR for seller accounts (currently a support hand-off)
- Real FIRC generation via PA-CB partner

## Running locally

```sh
# View the consent banner
# Open an incognito window → /
# (Banner renders only when the haat_consent cookie is absent)

# Trigger the export
# Sign in, then:
curl http://localhost:3000/api/v1/me/export -H "Cookie: …"

# Trigger the delete-request (requires a buyer session)
curl -X POST http://localhost:3000/api/v1/me/delete-request \
     -H "Content-Type: application/json" \
     -d '{"confirm": true, "reason": "Account no longer needed."}'
```
