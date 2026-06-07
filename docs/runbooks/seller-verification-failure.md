# Seller verification failure

When a seller can't complete onboarding because the KYC mock
(or real provider, post-launch) returns failure repeatedly.

## Common symptoms

- Aadhaar OTP doesn't arrive: seller never gets the SMS.
- PAN verification stays in "verifying…" past 60s.
- GST or IEC verification returns "no match" for a number the
  seller knows is correct.
- Bank penny-drop says "name mismatch" when the name is right.

## Triage

### Step 1 — confirm the surface error

In the admin panel, open `/admin/sellers/[sellerId]`. The
`audit_logs` for the seller will show:

- `seller.aadhaar_otp_sent` — OTP was minted, check `payload.maskedPhone`
- `seller.rep_phone_violation` — the rep impersonation guard fired
- KYC mock failures don't write audit logs by design (they're
  just retries against a flaky-by-design simulator)

### Step 2 — is the mock or the real provider running?

Check `KYC_PROVIDER` in Vercel env. `mock` is the MVP default.
If real, look up the provider's status page first.

### Step 3 — check the rep tool (field-rep onboardings)

If the seller was onboarded via `/field-rep`, the rep may have
mistyped the phone. Use the admin panel to inspect the masked
phone tail in `seller.rep_onboarding_started` audit payload.

## Containment

### For Aadhaar OTP

If the mock is being flaky, restart the dev server. In real
mode, ask the seller to:

1. Confirm the phone number on file is theirs (verify the
   masked tail).
2. Wait 5 minutes (rate-limit may apply).
3. Try the PAN+cheque alternative path — it skips OTP entirely.

### For GST / IEC

The mock returns a deterministic outcome based on the format.
If real GST/IEC verification fails, ask the seller to:

1. Confirm the GSTIN format (15 chars, ends in checksum).
2. Try without GST — seller can complete onboarding at the
   "new" tier without it.

### For bank penny-drop name mismatch

Common cause: seller's bank account is in a different name
(spouse / business). Ask them to either:

1. Update the seller name field on `/seller/signup/business` to
   match the bank record exactly.
2. Use a different account that matches their submitted name.

## Recovery

- Mark the seller's account `seller.tier='new'` if they got
  stuck at a partial state, then they can resume the signup
  flow from where they left off.
- For repeated failures, support can override via
  `/admin/sellers/[sellerId]` (the override is audit-logged per
  P6.C001-005).

## Long-term

- The KYC mock will be replaced by real providers in P4.C081
  (envelope encryption + KMS). Until then, deterministic mock
  failures are part of the onboarding contract.
- Wire the rep-mode Aadhaar surface to use the same audit
  trail the seller-self path uses — currently they diverge
  slightly (the rep variant audits more aggressively).
