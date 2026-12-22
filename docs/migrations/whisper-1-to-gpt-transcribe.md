# Migration Plan: `whisper-1` → `gpt-transcribe`

**Deadline:** February 26, 2027 (`whisper-1` shutdown)  
**Status:** Documented only (Sprint 1 WP2) — code still defaults to `whisper-1`  
**Official guides:** [Deprecations](https://developers.openai.com/api/docs/deprecations) · [Cookbook migration](https://developers.openai.com/cookbook/examples/migrating_from_whisper_to_gpt_transcribe) · [File transcription](https://developers.openai.com/api/docs/guides/speech-to-text)

## Affected inventory

| Location | Usage today |
|----------|-------------|
| `backend/server/live-brief-routes.js` | `formData.append('model', 'whisper-1')` on `POST /v1/audio/transcriptions` for Live Brief voice input; also sends `language: 'en'` |
| `docs/architecture/ARCHITECTURE.md` | Documents Whisper for Live Brief |
| Env / ops | Planned override: `OPENAI_TRANSCRIBE_MODEL` (see `backend/server/env.example`) |

No other runtime `whisper-1` call sites were found in application code (blog/marketing copy excluded).

## Recommended replacement

| Use case | Model |
|----------|--------|
| Uploaded / completed Live Brief recordings (current flow) | **`gpt-transcribe`** |
| Future live microphone streaming (not used today) | `gpt-live-transcribe` |

Endpoint stays **`POST /v1/audio/transcriptions`**. Only model ID and a few request/response fields change.

## API parameter / response deltas

| Area | `whisper-1` (today) | `gpt-transcribe` |
|------|---------------------|------------------|
| Model | `whisper-1` | `gpt-transcribe` |
| Language hint | single `language` string (we send `en`) | `languages` **array** (e.g. `["en"]`); empty array = auto-detect |
| Domain hints | free-form `prompt` only | `prompt` for context + optional `keywords` for literal terms |
| Response formats | `json`, `text`, `verbose_json`, `srt`, `vtt` | Prefer `response_format=json`; do **not** assume `srt`/`vtt`/`verbose_json` parity |
| Response body | `{ text: "..." }` (SDK / JSON) | JSON with `text`; may include detected-language metadata |
| File limits | ~25 MB; same common formats (webm, mp4, wav, …) | Same file endpoint constraints |

Live Brief only needs plain transcript text today — a JSON `{ text }` path is sufficient.

## Env var / feature flag

```bash
# Default remains whisper-1 until cutover is verified.
OPENAI_TRANSCRIBE_MODEL=whisper-1

# Staging / canary:
OPENAI_TRANSCRIBE_MODEL=gpt-transcribe
```

Implementation sketch (do in a follow-up PR before Feb 26, 2027):

1. Read `process.env.OPENAI_TRANSCRIBE_MODEL || 'whisper-1'`.
2. When model is `gpt-transcribe` (or any non-whisper model):
   - Send `languages: ['en']` instead of `language: 'en'`.
   - Set `response_format: 'json'` (or omit if default is JSON).
3. Keep parsing `data.text` for the transcript string.
4. Log `model` + latency on every Live Brief transcription for comparison.

## Rollout steps

1. **Prep (no prod traffic change):** Wire `OPENAI_TRANSCRIBE_MODEL` in `live-brief-routes.js` with whisper still the default; add a unit test that asserts form fields for both models.
2. **Staging canary:** Set `OPENAI_TRANSCRIBE_MODEL=gpt-transcribe` on staging. Run Live Brief with webm/mp4/wav fixtures (EN + HE if product supports Hebrew voice).
3. **Compare:** Latency p50/p95, empty/failed transcript rate, subjective quality on 10–20 real briefs.
4. **Prod canary:** Enable for a small % of users or a fixed admin test account via env on one Render instance.
5. **Full cutover:** Default code to `gpt-transcribe`; leave env override for emergency rollback to `whisper-1` until shutdown.
6. **Cleanup:** Remove whisper-specific `language` path after Feb 26, 2027; update ARCHITECTURE.md.

## Verification criteria

- [ ] Live Brief upload returns a non-empty `transcript` for webm, mp4, and wav.
- [ ] Summary + answer extraction still succeed (those use `OPENAI_AUX_MODEL` / Chat Completions, not Whisper).
- [ ] Error responses from OpenAI surface as 502/503 with actionable logs (model id included).
- [ ] No dependency on `srt` / `vtt` / word timestamps (we do not use them today).
- [ ] Rollback: setting `OPENAI_TRANSCRIBE_MODEL=whisper-1` restores prior behavior until the shutdown date.

## Out of scope for this WP

- Switching the default in production in this PR.
- Realtime / WebSocket live captioning (`gpt-live-transcribe`).
- Speaker diarization.
