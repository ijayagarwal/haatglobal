# Incident response

Use this when something is on fire. Stay calm, work the checklist,
write the post-mortem.

## Severity

| Sev | Definition | Response time | Page founder? |
| --- | --- | --- | --- |
| Sev 1 | Site down or payments broken — every visitor or every checkout fails | < 5 min | Yes, immediately |
| Sev 2 | One surface broken (e.g. seller dashboard 500s) or one provider down | < 30 min | Yes |
| Sev 3 | Degraded but workable — slow, partial feature outage | < 2 h | Async update |
| Sev 4 | Cosmetic / single-tenant — broken for one user only | Next business day | No |

## First 5 minutes

1. **Acknowledge**: post in the #incidents Slack channel (or
   founder DM at MVP) "investigating <one-line symptom>".
2. **Capture the signal**: what URL, what error, what user-id,
   what time. Screenshot or copy the exact response.
3. **Open the dashboards**:
   - Vercel → Deployments → current. Look for a red deploy in
     the last hour.
   - Supabase → Database → Reports. Look for query spikes,
     connection saturation.
   - Sentry → Issues. Filter by `last 1h`.
   - Stripe / Razorpay / PayPal dashboards if it's a payment
     issue.
4. **Decide: roll back or roll forward?** A Vercel deploy can be
   reverted from the Deployments tab in one click; don't agonise
   over root cause before un-breaking production.
5. **Write the running update**: append to the incident channel
   every 10 minutes even if nothing new — silence reads as
   abandonment.

## Containment by surface

### Buyer checkout

- Flip `PAYMENT_PROVIDER` env to a working provider in Vercel
  → Redeploy. (Routing across providers ships in P4.C007.)
- If the entire payment flow is broken, set
  `FEATURE_CHECKOUT_ENABLED=false` (BACKLOG: feature flag exists
  in `lib/flags/` at P6.C074, may not be live yet).

### Seller dashboard

- 90% of seller-side outages are auth-related. Check
  `middleware.ts` + the Supabase JWT signing key hasn't rotated.
- For payout failures, fall back to manual NEFT until the
  RazorpayX webhook resumes. Record the manual UTR in the
  `payouts` table.

### Webhooks

- If a provider stops sending webhooks, run their "replay" or
  "resend" feature for the affected window. Our handlers are
  idempotent (see `docs/security-audit.md` P6.C058 section).
- If we're sending 401 on valid signatures, the signing secret
  in env doesn't match the dashboard. Re-sync.

### Database

- If reads are slow, check `pg_stat_statements` via Supabase
  SQL editor. The hottest queries are the homepage data loader
  + the search ranking. Add indexes per `docs/perf-budgets.md`
  if you find a hot seq-scan.
- If a migration broke prod, do NOT auto-roll-forward. Restore
  from the latest snapshot per `docs/data-integrity.md` C062.

### AI provider (Anthropic)

- See the dedicated `ai-provider-outage.md` runbook.

## After the dust settles

1. Tag affected orders in `audit_logs` (action =
   `incident.affected`) so support can credit buyers.
2. Write a post-mortem in `docs/incidents/YYYY-MM-DD-<slug>.md`.
   Include: timeline, symptoms, root cause, what we did, what
   we'd do differently, prevention action items.
3. File any infrastructure follow-ups in BACKLOG.md.
4. If it was Sev 1 or Sev 2, brief the founder within 24 hours.
