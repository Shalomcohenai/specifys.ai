# Admin Journey Report (Sprint 12 Track B)

Admin-only page: `/pages/admin-journey.html`  
API: `GET /api/admin/journey/report` (requires existing `requireAdmin` Bearer token)

## What it shows

Hebrew RTL report of how real visitors move through Specifys.AI:

- Main path (cohort + total): visit → wizard_started → spec_generated → signup_completed → payment_completed
- Product usage (unordered): workspace, brief, AGENTS.md copy, Ask AI, Pro CTA
- Sources / devices / daily trend
- Initial 14-day goals from the first measurement day
- Recent `spec_feedback` as plain text only

Default filter: `trafficClass=human`. Raw / suspected_bot / internal totals are always visible; toggle includes non-human traffic.

Aligned with Track A writers in `backend/server/journey/` (`recordJourneyEvent`, `recordSpecFeedback`, `recordPaymentCompleted`): step allowlist, `trafficClass` ∈ {human, suspected_bot, internal}, `occurredAt` as Firestore Timestamp or ISO string, `uid`, attribution fields, feedback `{text, specMode}`, payments with `visitorId` `srv_<orderId>`.

## Person resolution + cohort policy

- VisitorIds that share a verified `uid` are one person. Webhook `payment_completed` events use `visitorId` `srv_<orderId>` and join via `uid`, inheriting that person's first-touch source, device and traffic class.
- If a uid is known as internal, its payment is internal.
- A payment that cannot be linked is **unlinked** — never counted as a new visitor.
- Main path is a **cohort**: a person counts at step N only if they also did every earlier main-path step in the range (arrival order does not matter). Beside each step, **total** counts everyone who reached that step any way.

## Firestore queries and indexes

**GitHub Actions does not deploy Firestore indexes.** This report prefers queries that work with **automatic single-field indexes**.

| Query | Shape | Composite needed? |
|-------|--------|-------------------|
| Events in range | `occurredAt >= from AND occurredAt < to ORDER BY occurredAt ASC LIMIT n` | **No** |
| Earliest event | `ORDER BY occurredAt ASC LIMIT 1` | **No** |
| Feedback in range | `occurredAt >= from AND occurredAt < to ORDER BY occurredAt DESC LIMIT n` | **No** |
| Traffic filter | In-memory after fetch | **No** |

Optional composites from Track A remain in `backend/firestore.indexes.json` (`step`+`occurredAt`, `trafficClass`+`step`+`occurredAt`, `sessionId`+`occurredAt`) for other writers/tools. **This report does not require those composites**, and it does not list single-field+`__name__` entries (Firestore creates those automatically and rejects them on deploy). Deploy Track A composites only when another tool needs them:

```bash
cd backend && npx firebase deploy --only firestore:indexes
```

If a query fails or an index is missing, the API returns `dataUnavailable: true` with `queryError` / `indexRequired`. The page shows that error plainly and **never** paints a zeroed funnel as if measurement were empty.

## Env / ops

No new environment variables. Uses existing Firebase Admin credentials and admin email allowlist (`specifysai@gmail.com` via `admin-config.js`).

Query bounds: max 15 000 journey events and 100 feedback rows per request; truncation is surfaced in the UI.

## Local fixture UI (tests / screenshots)

```
/pages/admin-journey.html?fixtures=sample
/pages/admin-journey.html?fixtures=empty
/pages/admin-journey.html?fixtures=error
```

## Privacy

Responses never include emails, raw visitor ids, or uids.
