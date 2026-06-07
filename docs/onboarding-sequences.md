# Onboarding sequences + invite tooling — Plan P6.C076-080

Captures the closed-beta invite mechanics + the lifecycle email
sequence that anchors first-week activation.

## Bulk seller invites — C076

`scripts/invite-sellers.ts` reads a CSV of seller emails and
fires `WelcomeSeller` to each one. The signup URL the email
points at is the standard `/seller/signup/business`; referral
attribution lands when the seller signs up (per existing
analytics taxonomy).

```sh
# CSV shape (header required)
email,name,referral
priya@example.com,Priya Sharma,jaipur-pilot
rajesh@example.com,Rajesh Kumar,bangalore-pilot

npm run invite:sellers -- ./sellers.csv
```

Idempotent — `sendWelcomeSellerEmail` keys on `to`, so re-running
the script with the same list is a no-op.

## Buyer invite codes — C077

Closed-beta gating via short codes. Each row in
`invite_codes` has:

| Field | Purpose |
| --- | --- |
| `code` | 8 uppercase alphanumerics (no confusable glyphs `0OIl`) |
| `scope` | `buyer` / `seller` |
| `maxUses` | Cap — defaults to 1 (one-shot) |
| `usesCount` | Incremented on each redemption |
| `expiresAt` | Optional — null = never expires |
| `createdByUserId` | Admin who minted |
| `disabled` | Hard-disable without deleting |

Pure redemption logic in `lib/invite/redeem.ts`:

```ts
decideRedeem(code, expectedScope, now): { ok: true } | { ok: false, reason: "disabled" | "expired" | "exhausted" | "scope_mismatch" }
```

Evaluation order: disabled → expired → exhausted → scope. 11
boundary tests in `tests/unit/invite-redeem.test.ts` pin every
edge (exact expiry boundary, exact exhaustion, scope mismatch,
disabled-trumps-everything).

`mintCodeString(rand, length)` generates fresh codes using
alphabet `A-HJ-NP-Z2-9` so a buyer typing the code from a flyer
doesn't confuse `0/O`, `1/I`, or `l`.

Migration 0037 adds the `invite_codes` table.

## Lifecycle nudges — C078 + C079

One template, four (audience × stage) variants. Stages: day 3
and day 7 after signup. The cron `/api/v1/cron/lifecycle-nudges`
runs daily; `lib/sequences/eligibility.ts` decides who's in the
window:

- **day 3 window**: `signupAt + 3d ≤ now < signupAt + 4d`
- **day 7 window**: `signupAt + 7d ≤ now < signupAt + 8d`

The +1d window keeps the cron tolerant of weekend skips or brief
outages; once a user falls past the window the touch never
sends (no point landing the day-3 nudge on day 14).

Audience split:

- `users.type === 'seller'` → seller copy
- `users.type === 'buyer'` or `'b2b_buyer'` → buyer copy
- Other types skipped (admin, support, field_rep)

Idempotency at the send layer keys on
`lifecycle-{audience}-{stage}:{userId}` so the cron is safe to
over-fire.

10 boundary tests pin the eligibility windows.

### Copy

| Variant | Subject |
| --- | --- |
| seller · day3 | A quick lift for your listings |
| seller · day7 | Let's get your story published |
| buyer · day3 | Three days in — a few pieces to see |
| buyer · day7 | A week with haat |

Voice: single short paragraph, single CTA, no checklist creep.

### Cron contract

```sh
curl -X POST http://localhost:3000/api/v1/cron/lifecycle-nudges \
  -H "Authorization: Bearer $CRON_SECRET"
```

Same `CRON_SECRET` Bearer-header contract as every other cron.
Returns `{ok, scanned, sent, errored}`.

## Backlog

- Invite-code redemption Server Action wired into `/signup`
  (the schema + helpers ship in this stretch; the UI surface
  lands at admin-launch time)
- `/admin/invites` mint + list page
- Referral-source column on `users` so the analytics funnel
  attributes per-cohort (currently the signup is tracked but
  the referral source isn't persisted)
