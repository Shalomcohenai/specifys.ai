# Sprint 12 Track A — Journey measurement

Shared contract for `journey_events` / `spec_feedback`. Track B builds the admin report on this shape.

## Dual GA4 IDs

| ID | Role |
|----|------|
| `G-4YR9LK63MR` | Confirmed **specify-ai** Firebase `measurementId` (also dual-configured into gtag) |
| `G-RWBT69JCM7` | Jekyll `_config.yml` `google_analytics` and historical primary gtag.js load ID |

**Finding:** Both appear intentional and are loaded everywhere analytics ran before. Do **not** drop `G-RWBT69JCM7` until GA Admin ownership is verified. If it is an unused/orphan property, remove it in a follow-up after confirming zero needed reporting there.

## Manual setup

1. Deploy Firestore rules (`journey_events`, `spec_feedback` deny client read/write).
2. Deploy Firestore indexes from `backend/firestore.indexes.json` (journey composite indexes).
3. No new env vars required for ingest. Existing `FRONTEND_URL` / Lemon secrets unchanged.
4. Optional GA4: mark journey-mirrored key events in the specify-ai property if desired (`spec_generated`, `signup_completed`, `checkout_started`, `payment_completed`). Journey storage does not depend on GA4 key events.
5. Internal QA: open any page with `?internal=1` (persists in localStorage). Clear with `?internal=0`.

## Classification (server)

- **internal:** admin emails, `*@mail.grokbot.com`, client `?internal=1` flag, localhost/preview hosts, Lemon test-mode payments
- **suspected_bot:** known bot UAs, automation UAs, ≥2 automation signals — events are stored, never dropped
- **human:** default when unsure; never classified by country

## Steps → fire sites

| Step | Where it fires |
|------|----------------|
| `visit` | `analytics-bootstrap` on product + marketing pages |
| `wizard_started` | `assets/js/pages/new-spec.js` |
| `spec_generated` | `assets/js/pages/new-spec.js` (replaces wizard_completed + spec_generated twin) |
| `spec_viewed` | `assets/js/spec-v2/ui/app.js` (`meta.mode`: preview/example/saved/share) |
| `signup_completed` | `pages/auth.html` (journey bridge; verified token on ingest) |
| `workspace_opened` | Spec Viewer CTA + Workspace boot (session-deduped) |
| `agents_md_copied` | Spec Viewer + Workspace |
| `brief_opened` | `assets/js/pages/spec-brief.js` |
| `ask_ai_used` | Spec Viewer Ask AI |
| `pro_cta_clicked` | Wizard / Spec Viewer / Profile (no `pro_upgrade_clicked` twin) |
| `checkout_started` | `assets/js/pages/pricing.js` |
| `payment_completed` | Lemon `order_created` webhook only (idempotent on order id; test → internal) |
| `feedback_submitted` | After Spec Viewer feedback submit → `spec_feedback` + journey step |
