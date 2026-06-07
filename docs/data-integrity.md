# Data integrity + backups — Plan P6.C061-065

Captures haat's data-protection (in the operational sense) +
backup + recoverability posture at the close of Phase 6 chunks
C061-065. Pairs with `compliance-posture.md` which covers the
legal-side data-subject rights.

## C061 — Backup schedule

| Layer | Mechanism | Cadence | Retention |
| --- | --- | --- | --- |
| Logical snapshot | Supabase managed daily snapshot | Daily, 00:00 UTC | 7 days (paid plan) |
| Point-in-time recovery | Supabase WAL streaming | Continuous, 60s lag | 7 days |
| Storage bucket (products / story / KYC) | Supabase object versioning | On every write | 30 days |
| Application config | Git (this repo) | On every push | Infinite |

**RPO target: 1 hour.** Achieved via WAL streaming — the latest
committed transaction lives at most 60 seconds behind real-time.
**RTO target: 4 hours.** A full snapshot restore on Supabase's
managed infrastructure runs in 30-90 minutes for the MVP DB
size; the additional headroom is for sanity checks +
notification of stakeholders.

The schedule is verified via the Supabase dashboard → Database
→ Backups (manual check before each soft-launch tag).

## C062 — Restore drill runbook

Run **quarterly** (BACKLOG: automate as an annual CI workflow
once a staging project exists).

1. Note current production project ref + timestamp.
2. In Supabase dashboard, open Database → Backups, click "Create
   restore" against yesterday's snapshot.
3. Supabase provisions a new project with the restored data;
   wait for "ready".
4. Connect with `psql $RESTORE_DATABASE_URL` and run the
   smoke queries below. Each should return non-zero rows:

   ```sql
   SELECT count(*) FROM public.users;
   SELECT count(*) FROM public.products WHERE status='published';
   SELECT count(*) FROM public.orders WHERE placed_at > now() - interval '7 days';
   SELECT count(*) FROM public.sellers WHERE deleted_at IS NULL;
   ```

5. Pick three recent order numbers from the production logs.
   For each, run:

   ```sql
   SELECT order_number, status, total_minor, currency, placed_at
   FROM public.orders WHERE order_number = $1;
   ```

   Confirm the row exists with the same values you'd expect from
   the snapshot's wall-clock time.

6. Spot-check three published product slugs — verify
   `products.title_en`, `products.base_price_inr`, and that the
   `product_media` row count matches production at the snapshot
   time.

7. Tear down the restored project once the drill passes (or open
   a ticket if it fails).

A drill failure blocks the next soft-launch tag.

## C063 — Soft-delete recoverability

`lib/db/schema/_shared.ts` defines `timestamps` (`createdAt`,
`updatedAt`, `deletedAt`) and spreads it into every table. So
every row is soft-deletable; setting `deletedAt` removes it from
public reads but leaves the data on disk.

| Surface | Soft-delete trigger | Recovery window | Recoverability |
| --- | --- | --- | --- |
| `users` (buyer / seller / B2B) | Admin (`softDeleteUser`) or self (`/me/delete-request`) | 90 days | Admin can `restoreUser`; the row stays intact until C064 cron runs |
| `products` | Seller archive action | Indefinite (no purge cron yet) | Re-publishable; cascade-protected from buyer reads via `status` |
| `orders` | Never soft-deleted (legal retention) | N/A | — |
| `sellers` | Admin `suspendSeller` (no `deletedAt`) | N/A | `unsuspendSeller` |
| `audit_logs` | Never deleted (compliance) | N/A | — |
| `collections` | `unpublishCollection` (clears `publishedAt`) | Indefinite | Republishable |
| `seller_stories` | Hidden via `sellers.storyPublished=false` | Indefinite | Toggle back on |

Inside the 90-day window for users, an admin can restore via
`/admin/users/[userId]`. After 90 days the `users` row is
hard-purged (C064 below) and recovery is no longer possible —
this is the GDPR / DPDP compliance commitment.

## C064 — Hard-purge cron

`lib/compliance/hard-purge.ts` + `scripts/compliance-hard-purge.ts`.

### What runs

`runHardPurge(now)`:

1. Selects `users` with `deletedAt IS NOT NULL AND deletedAt <
   now() - 90 days`.
2. For each user, in a transaction:
   - Scrub PII on preserved `orders` rows (the seller still
     needs the order record for tax + dispute history):
     `buyerEmail → "[purged]"`, `buyerPhone → null`,
     `shipTo → {fullName: "[purged]", line1: "[purged]", …}`.
   - Hard-delete the `users` row. Foreign keys with
     `ON DELETE CASCADE` (wishlists, carts, cart_items,
     view_history, buyer_addresses, buyer_payment_methods)
     remove the related rows automatically. FKs with
     `ON DELETE SET NULL` (orders, RFQs) leave the row intact
     but null the user link.
   - Write `audit_logs` row with `action = "user.hard_purge"`
     so we keep accountability for the act of erasure even
     though the user record is gone.

Boundary tests (`tests/unit/compliance-purge-window.test.ts`)
pin the 90-day window decision: doesn't fire same-day,
doesn't fire at exactly 90 days, fires just past 90 days, fires
indefinitely after. Future `deletedAt` (clock-skew defense)
returns false.

### When it runs

```sh
npm run compliance:purge
```

Scheduled invocation is BACKLOG once the Vercel Cron / Supabase
Edge Function decision lands. Manual invocation also works — the
sweep is idempotent.

### What it doesn't do (yet)

- Doesn't purge soft-deleted **sellers** (they have payouts /
  GST records that need a manual close-out, per the
  `/me/delete-request` 409 handling). Tracked in BACKLOG.
- Doesn't purge soft-deleted **products** (sellers may un-
  archive months later; no GDPR pressure since these aren't
  PII). Tracked in BACKLOG.
- Doesn't scrub PII inside `audit_logs.payload` (some entries
  contain the original email at delete time). A separate pass
  that walks `audit_logs` for purged user-ids is BACKLOG.

## C065 — Gate

`npm run check` + `npm run test:unit` (1163 + 9 new = 1172
passing) + `npm run build`. Quarterly restore drill is BACKLOG
on the operations calendar.

## Known gaps + tracked work

- Quarterly restore drill automation (CI workflow once staging
  exists)
- Hard-purge cron scheduling (Vercel Cron / Supabase Edge)
- Seller hard-purge path (currently support hand-off)
- Product hard-purge path
- `audit_logs.payload` PII scrub for purged users
- Per-user-id index on `audit_logs(targetId)` is already in
  place; the scrub pass uses it.

## Running locally

```sh
# Trigger the purge sweep manually
npm run compliance:purge

# Unit tests for the window
npm run test:unit -- compliance-purge-window
```
