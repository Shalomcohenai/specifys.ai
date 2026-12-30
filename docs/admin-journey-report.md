# Admin Journey Report (Sprint 12 Track B)

Admin-only page: `/pages/admin-journey.html`  
API: `GET /api/admin/journey/report` (requires existing `requireAdmin` Bearer token)

## What it shows

Hebrew RTL report of how real visitors move through Specifys.AI:

- Main path (unique visitors): visit → wizard_started → spec_generated → signup_completed → payment_completed
- Product usage (unordered): workspace, brief, AGENTS.md copy, Ask AI, Pro CTA
- Sources / devices / daily trend
- Initial 14-day goals from the first measurement day
- Recent `spec_feedback` as plain text only

Default filter: `trafficClass=human`. Raw / suspected_bot / internal totals are always visible; toggle includes non-human traffic.

## Out-of-order policy

Step counts are independent unique `visitorId` sets. A later step may appear without an earlier one. Conversion rates on the main path are capped at 100%; drop-off never goes negative.

## Firestore

Collections (written by Track A):

- `journey_events`
- `spec_feedback`

Indexes added in `backend/firestore.indexes.json`:

- `journey_events`: `occurredAt` ASC
- `journey_events`: `trafficClass` ASC + `occurredAt` ASC
- `spec_feedback`: `occurredAt` DESC / ASC

Deploy indexes before relying on production queries:

```bash
cd backend && npx firebase deploy --only firestore:indexes
```

## Env / ops

No new environment variables. Uses existing Firebase Admin credentials and admin email allowlist (`specifysai@gmail.com` via `admin-config.js`).

Query bounds: max 15 000 journey events and 100 feedback rows per request; the UI shows a truncation notice when capped.

## Local fixture UI (tests / screenshots)

```
/pages/admin-journey.html?fixtures=sample
/pages/admin-journey.html?fixtures=empty
/pages/admin-journey.html?fixtures=error
```

Fixture mode skips Firebase auth and loads JSON from `/assets/fixtures/journey-report/`. A banner always marks the data as test fixtures.

## Privacy

Responses never include emails, raw visitor ids, or uids.
