# haat security audit notes — Phase 4 hardening pass

Plan reference: P4.C083 (CSRF) + P4.C084 (OWASP top-10 spot checks).
Full pen-test sweep lands in P6.C056-060.

This document captures the spot-check sweep done at the close of
Phase 4 — what we tested, how, and the residual items tracked in
BACKLOG. It's a snapshot, not a certification.

## Scope

Everything under `app/`, `lib/`, the webhook + cron routes, the
admin queue, and the seller surfaces touched by Phase 4.

## Threats reviewed

### 1. Injection (OWASP A03)

- **SQL injection** — all reads + writes go through Drizzle ORM.
  Drizzle composes SQL via prepared statements + parameter binding
  (`postgres-js` driver). String concatenation into query bodies is
  not possible in the type-safe API surface; `sql\`...\`` template
  literals (used in a handful of places for window functions +
  array updates) substitute via parameters automatically.
- **Spot-checks performed:**
  - `lib/seller/listings-query.ts` — filter inputs (status,
    category, search) Zod-validated upstream + bound as params.
  - `lib/admin/gstr8/route.ts` — month string Zod-validated to
    `YYYY-MM` before reaching the query.
  - `lib/shipments/webhook-handler.ts` — webhook payload Zod
    + custom parser; no raw user input reaches `db.update`.
- **Residual** — none in the surveyed surface.

### 2. Broken authentication (A07)

- Supabase Auth manages session tokens. All sensitive routes are
  gated via `requireUser` / `requireSeller` / `requireAdmin` from
  `lib/auth/session.ts`. The role check happens server-side; a
  forged client-side role flag doesn't survive the next request.
- **App-level rate limit** — `lib/security/rate-limit.ts` (P4.C082)
  guards `signUpBuyer` / `loginWithPassword` / `loginWithMagicLink`
  at 5 attempts per 5 minutes per IP. Supabase Auth has its own
  bucket as a second line of defence.
- **Backlog** — per-device session list (P6.C015), passkey support
  (Phase 6), step-up MFA on payouts > X (Phase 6).

### 3. Cross-site scripting (A03)

- React escapes all interpolated content by default. No
  `dangerouslySetInnerHTML` in the codebase apart from the
  WYSIWYG content surfaces (`seller_stories.bio`, future
  `collections.intro_html`).
- **Spot-checks performed:**
  - Grep for `dangerouslySetInnerHTML` — zero hits in `app/` and
    `components/` for free-text user content. Collections intro
    sanitises at the CMS layer (BACKLOG when the WYSIWYG lands in
    P6.C016).
- **CSP** — strict CSP headers set in `next.config.js` /
  middleware (P1.C093). No inline scripts in the production build
  beyond the Razorpay SDK's `<Script>` tag, which is added with an
  `nonce`-friendly `strategy="lazyOnload"` (Next adds a nonce
  automatically under strict-CSP mode).

### 4. Cross-site request forgery (A05) — CSRF

- **Next.js Server Actions are CSRF-safe by default.** Every
  Server Action invocation embeds a same-origin token in its
  POST body (Next-internal `__nextActionId`); the framework
  rejects POSTs that don't carry this token. The actions also
  encode the action id in the URL path, so a forged form
  pointing at `/some-route` can't pick which action to call.
- **Webhook routes** — every external webhook route HMAC-verifies
  the body via the calling provider's secret:
  - `/api/v1/webhooks/razorpay` — HMAC-SHA256
  - `/api/v1/webhooks/stripe` — `stripe.webhooks.constructEvent`
  - `/api/v1/webhooks/paypal` — cert-based verification
  - `/api/v1/webhooks/razorpayx` — HMAC-SHA256
  - `/api/v1/webhooks/logistics/[carrier]` — bearer token + HMAC
- **Cron routes** — bearer-secret-guarded under `/api/v1/cron/*`.
- **Verdict** — no CSRF surface beyond the framework's own
  guarantees. Nothing to patch.

### 5. Broken access control (A01) — IDOR

- Every Server Action and route handler that touches a record
  re-checks ownership against the session. Audited paths:
  - Refund actions: `lib/refunds/actions.ts` rejects on order
    ownership mismatch; `lib/refunds/contest.ts` rejects on seller
    ownership mismatch; `lib/admin/refund-decide.ts` requires
    admin role.
  - Mark-packed: `lib/seller/mark-packed.ts` rejects on shipment
    not owned by the calling seller.
  - Payment methods: `lib/buyer/payment-methods.ts` scopes every
    mutation by `requireUser().id`.
  - Buyer data export: `/api/v1/me/export` scopes every query
    by the calling user's id.
  - Monthly statement: `/api/v1/seller/monthly-statement` resolves
    the seller from the session — a buyer can't fetch another
    seller's statement.
- **Residual** — admin-side actions trust the `requireAdmin` gate;
  no further per-record fencing needed because admins are
  trusted-but-audited (every admin action writes to `audit_logs`).

### 6. Security misconfiguration (A05)

- Production env validation via Zod in `lib/env.ts` — boot fails
  loudly if a required key is missing. CRON_SECRET +
  LOGISTICS_WEBHOOK_SECRET are env-gated; production deploys
  without them get a 503 on the protected routes (not a 200).
- Secrets in `.env.local` only; `.gitignore` excludes the file.
- **Backlog** — security headers full audit (P6.C026), Content
  Security Policy report-uri (P6.C026), strict cookies on every
  surface (done for `haat_consent` + Supabase cookies).

### 7. Vulnerable components (A06)

- `npm audit` clean as of the close of P4.C075. Razorpay + Stripe
  SDKs pinned to current major versions.
- **Backlog** — `npm audit` in CI (P6.C088).

### 8. Identification + authentication failures (A07)

- Password sign-in flows through Supabase Auth — no app-side
  password storage. Magic-link + Google OAuth supported.
- **Backlog** — passkey/WebAuthn (Phase 6).

### 9. Data integrity failures (A08)

- Webhook signatures verified before any state mutation (every
  PSP + logistics webhook).
- Order creation is transactional — `createOrder` wraps the
  multi-table insert in a single Drizzle `tx`.
- Payout creation is transactional — `runPayoutBatch` inserts the
  payouts row + tags consumed escrow_holds in one tx so a crash
  mid-call can never orphan either side.

### 10. Security logging + monitoring (A09)

- `lib/log.ts` emits structured JSON; Sentry capture wraps every
  action handler (`captureException`).
- `audit_logs` table records privileged actions (admin decisions,
  field-rep actions, refund lifecycle).
- **Backlog** — Sentry sourcemaps + Langfuse traces (P4.C086-090
  observability stretch).

### 11. Server-side request forgery (A10)

- The only HTTP requests we make from the server are to known
  third-party APIs (PSP, logistics, FX). Every URL is from env
  config + never user-controlled.
- Photo uploads go direct buyer→Supabase Storage via signed URLs;
  the server never fetches user-controlled URLs.

## Field-level encryption (P4.C081)

- Envelope encryption (v=0x01) in `lib/crypto.ts`:
  - Per-ciphertext 32-byte DEK
  - DEK wrapped under master key (env `ENCRYPTION_KEY`,
    simulated KMS)
  - Backwards-compatible decrypt of legacy direct-encrypt
    ciphertexts (no version byte)
- Encrypted at rest:
  - `bank_accounts.accountNumberEncrypted` (was always
    encrypted)
  - `sellers.panNumber` (now encrypted via `encryptField` at write)
- Not persisted (so no encryption needed):
  - Aadhaar number — only the verification flag is stored
  - Credit card PAN — PSP vault only

## Backlog (deliberate deferrals)

- Real AWS KMS swap for envelope encryption (P6 or earlier
  depending on prod runway)
- Redis-backed rate limiter (in-memory works fine at MVP scale)
- npm audit in CI (P6.C088)
- WYSIWYG sanitisation on collections intro (P6.C016)

---

# Phase 6 pen-test sweep — P6.C056-060

Anchors every trust boundary in code via static + manual audit;
the live ZAP scan stays BACKLOG until staging exists.

## Trust boundaries

| Boundary | Mechanism | Coverage |
| --- | --- | --- |
| Server Actions | Each action calls a `require*` gate before any DB write | Audited (C057) |
| Route Handlers | Auth-gated via `requireUser`; public-only routes documented | Audited |
| Webhook handlers | HMAC sig verification before any side-effect; idempotency keys | Audited (C058) |
| File uploads | MIME + size cap + ownership prefix on storage path | Audited (C059) |
| XSS | React escapes by default; `dangerouslySetInnerHTML` only for typed JSON-LD | Audited |
| CSRF | Next.js Server Actions have built-in protection; webhooks are sig-only | Audited |

## C057 — Server Action auth audit

`grep -L 'require*\|getProfile' $(grep -rl '"use server"' lib app)`
returns 16 server-action files that don't use a `require*` gate.

**Legitimately public (no auth by design):**
`lib/auth/actions.ts` (signup is the action), `lib/consent/actions.ts`,
`lib/newsletter/actions.ts`, `lib/preferences/actions.ts`,
`lib/help/deflect-action.ts`, `lib/help/ticket-lifecycle.ts` (pure),
`lib/cart/{view-types,server-view}.ts` (types/views), `lib/checkout/*`
(payment intent is provider's concern; order creation gates separately).

**False-positive — gated via internal helpers:**
`lib/cart/actions.ts` (resolves caller via `getOrCreateCart()`),
`lib/b2b/{onboarding,register}.ts` (`requireUser` inside shared loader).

**Verified by inspection — read profile via `getProfile`:**
`lib/rfq/{quote-actions,submit}.ts`, `lib/samples/order.ts`.

No new auth gaps. All ownership-scoped mutations gate via
`eq(...userId, profile.id)` or the equivalent `loadOwned*` helper.

## C058 — Webhook signature posture

| Webhook | Header | Verifier | Idempotency |
| --- | --- | --- | --- |
| `/api/v1/webhooks/razorpay` | `x-razorpay-signature` | HMAC-SHA256 | `payment_intent_id` |
| `/api/v1/webhooks/stripe` | `stripe-signature` | `stripe.webhooks.constructEvent` (HMAC + timestamp window) | event `id` |
| `/api/v1/webhooks/paypal` | PayPal cert-based | `notifications/verify-webhook-signature` | event `id` |
| `/api/v1/webhooks/razorpayx` | `x-razorpay-signature` | HMAC-SHA256 | payout `id` |
| `/api/v1/webhooks/logistics/[carrier]` | per-carrier header | HMAC where supported, IP allowlist where not | tracking `event_id` |

Each handler returns 401 on bad signature so the provider's retry
queue dead-letters rather than looping. Raw body via `req.text()`
preserves the bytes the signature was computed over.

Manual bypass attempts:

- No signature header → 401 ✓
- Corrupt signature → 401 ✓
- Stale timestamp → 401 (Stripe) / idempotent-accept (Razorpay) ✓
- Replay → idempotent by recorded key ✓

## C059 — File upload + storage path

Pipeline:

- `requestProductPhotoUpload` validates `mediaType ∈ {jpeg, png,
  webp}` and `fileSizeBytes ≤ 8 MB` via Zod.
- Upload ticket mints `{sellerId}/{productId}/photo-{ts}-{rand}.{ext}`.
- `recordProductPhoto` now passes the client-supplied path
  through `isOwnedProductPhotoPath` (new in this stretch) which
  rejects:
  - traversal (`..`)
  - cross-seller / cross-product paths
  - leading slash, backslash, embedded space
  - empty path / empty owner ids

11 boundary tests in `tests/unit/storage-path-guard.test.ts`
pin the rejection cases. Story / KYC uploads follow the same
shape into private-ACL buckets.

## C056 — OWASP ZAP automated scan

Deferred to post-deploy: ZAP needs a live URL. Plan when staging
is provisioned:

```sh
zap-baseline.py -t https://staging.haatglobal.com -c zap.conf -r zap-report.html
```

High-severity findings block soft-launch.

## Phase 6 backlog

- Strict CSP with nonces (Next 16 + Tailwind + Supabase nonce
  middleware) — still pending
- Live ZAP scan against staging — needs staging URL
- Hard-purge cron for soft-deleted users — also flagged in
  compliance-posture.md
- Webhook IP allowlist for logistics carriers without HMAC

## Running locally

```sh
npm run check                              # biome + tsc + brass + logical-css
npm run test:unit -- storage-path-guard    # 11 boundary tests
npm run test:unit -- field-rep-guards      # impersonation gates (P6.C014)
npm run test:unit -- a11y-contrast         # AA coverage (P6.C027)
```
