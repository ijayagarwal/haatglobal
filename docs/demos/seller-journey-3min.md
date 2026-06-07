# Demo script — Seller journey (3 min)

Plan P6.C092. Recording target: 3 minutes ± 15 seconds.

## Setup before recording

1. Fresh incognito Chrome, viewport 1440×900.
2. Local prod build running: `npm run build && npm run start`.
3. Have a fresh email handle ready for signup (gmail+ alias is
   fine).
4. Have 3-4 product photos pre-staged on your desktop (a
   handwoven shawl makes the best demo subject).
5. Open the dev email previews tab in a second browser:
   `http://localhost:3000/api/dev/email` (so you can show the
   transactional emails firing).

## Beat sheet

### 0:00 — Marketing landing (15s)

- Open `/sell` (the seller marketing page).
- Quick scroll: hero, three-pillar value prop, pricing tiers,
  the field-rep path callout.
- Click "Start your shop".

### 0:15 — Signup step 1 — Account (25s)

- Land on `/seller/signup/account`.
- Point out the 5-step progress strip at the top (Account →
  Business → Identity → GST/IEC → Bank).
- Sign up with email + password. The Seller Terms checkbox is
  mandatory.
- Submit → redirect to `/seller/signup/business`. A welcome
  email lands (cut to the dev email previews tab briefly).

### 0:40 — Step 2 — Business basics (20s)

- Fill the form: business name, business type (proprietorship),
  city + state + pincode, primary category (click the
  Handwoven Textiles icon in the 12-icon grid), languages
  spoken (Hindi + English chips).
- Submit → step 3.

### 1:00 — Step 3 — Identity (30s)

- Aadhaar flow (the default tab).
- Type a 12-digit Aadhaar.
- Click "Send OTP" → success state, masked phone shown.
- Type the dev OTP `123456` → sage success banner "Identity
  verified".
- Submit → step 4.

### 1:30 — Step 4 — GST/IEC (15s)

- Skip GST (toggle "Do you have GST?" off — kept at New tier
  on purpose to show the tier explanation copy).
- Same for IEC.
- Click "Skip for now" → step 5.

### 1:45 — Step 5 — Bank (20s)

- Type a valid IFSC + account number + name.
- Click "Verify". Mock penny-drop returns name match in 2s.
- Sage success → "Complete" page.

### 2:05 — Dashboard (15s)

- Land on `/seller`. Greeting strip "Good morning, …", four
  metric tiles (zeros for a fresh seller), "Needs your
  attention" empty state ("All caught up. Time for chai.").
- Tier banner at the bottom: "Current tier: New. 5 successful
  orders + GST unlock haat verified."

### 2:20 — AI Listing Creator (30s)

- Click "Add a listing".
- Choose "Quick (AI-assisted)".
- Photos step: drag 3 photos from the desktop. Reorder so the
  hero shot is first.
- Describe step: type "Handwoven Banarasi silk shawl, indigo
  with brass thread border. Made in Varanasi."
- Category step: AI pre-selects Handwoven Textiles + a
  subcategory.
- Generate: RangoliLoader cycles. The Claude call returns in
  ~15s with title, description, tags, suggested HS code,
  suggested USD price band.
- Review step: edit one field (drop the price slightly).
- Publish.

### 2:50 — Listing visible (10s)

- Redirect to the listing detail in seller view.
- Click "View as buyer" → public product page `/products/<slug>`
  with the GI stamp area, tier badge, ERS pill.
- Cut to homepage `/` — the listing now shows in "Just
  landed".

### 3:00 — End frame

## What to point at if asked

- "How long did the AI generate take?" — 15-30s typical, 60s
  p95 ceiling.
- "Where does the price come from?" — seller-supplied INR
  base; landed cost added at checkout per destination.
- "What did the Aadhaar step really do?" — mock provider in
  dev (OTP always 123456); real UIDAI integration ships
  post-MVP.
- "Could the field-rep have done this?" — yes, with the seller
  present for the Aadhaar OTP step. Demo of /field-rep is a
  separate clip (see field-rep-walkthrough.md, BACKLOG).
