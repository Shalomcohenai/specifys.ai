/**
 * Run: node --test assets/js/home-v2/home-breakdown.test.js
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

test('homepage breakdown markup exposes stage detail panel and top sync header', async () => {
  const html = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
  assert.match(html, /data-bd-detail/);
  assert.match(html, /Tasks generated in this stage/);
  assert.match(html, /Key highlights &amp; guardrails/);
  assert.match(html, /Synced to AI Agents/);
  assert.match(html, /Ready for your dev or AI coder/);
  assert.match(html, /Database · Login · Offline Sync/);
  assert.doesNotMatch(html, /Remote MCP &amp; AGENTS\.md/);
  assert.doesNotMatch(html, /DB · Auth · Sync Queue/);
  assert.match(html, /hv-bd-sync__link/);
  assert.match(html, /data-bd-sub="2"[^>]*role="button"/);
  assert.match(html, /role="button"[^>]*data-bd-phase="2"|data-bd-phase="2"[^>]*role="button"/);
  assert.match(html, /data-bd-sub="1"[^>]*aria-pressed="true"/);
  assert.match(html, /data-bd-phase="1"[^>]*aria-pressed="true"/);
  assert.doesNotMatch(html, /role="tablist"/);
  assert.doesNotMatch(html, /role="tab"/);
  assert.doesNotMatch(html, /aria-selected/);
  assert.doesNotMatch(html, /data-bd-toggle/);
  assert.doesNotMatch(html, /hv-bd-pulse/);
  assert.doesNotMatch(html, /Synced to your AI Agents/);
});

test('homepage breakdown script cycles stages at 6s and seeds stage task copy', async () => {
  const js = await readFile(new URL('./home-v2.js', import.meta.url), 'utf8');
  assert.match(js, /STAGE_MS\s*=\s*6000/);
  assert.match(js, /REQ-001/);
  assert.match(js, /Define offline habit logging rules/);
  assert.match(js, /Every requirement gets a stable REQ ID/);
  assert.match(js, /SCR-001/);
  assert.match(js, /DB-001/);
  assert.doesNotMatch(js, /sync queue|Remote MCP/i);
  assert.match(js, /TASK-003/);
  assert.match(js, /DRIFT-002/);
  assert.doesNotMatch(js, /Pause/);
});

test('spec-v2 screen switcher CSS keeps SCR buttons spaced', async () => {
  const css = await readFile(new URL('../../css/spec-v2/spec-v2.css', import.meta.url), 'utf8');
  assert.match(css, /\.s2-screen-switcher\s*\{[^}]*gap:\s*10px/s);
  assert.match(css, /\.s2-screen-switch\s*\{[^}]*padding:\s*6px\s+12px/s);
  assert.match(css, /white-space:\s*nowrap/);
});
