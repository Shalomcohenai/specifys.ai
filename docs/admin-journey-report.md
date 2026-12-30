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

## Person resolution + cohort policy

- VisitorIds that share a verified `uid` are one person. Webhook `payment_completed` events use `visitorId` `srv_<orderId>` and join via `uid`, inheriting that person's first-touch source, device and traffic class.
- If a uid is known as internal, its payment is internal.
- A payment that cannot be linked is **unlinked** — never counted as a new visitor (shown in traffic totals and a sources row `unlinked`).
- Main path is a **cohort**: a person counts at step N only if they also did every earlier main-path step in the range (arrival order does not matter). Rates are ≤100% by construction. Beside each step, **total** counts everyone who reached that step any way (e.g. direct signup).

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
