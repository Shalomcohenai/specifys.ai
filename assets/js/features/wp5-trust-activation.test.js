/**
 * Sprint 1 WP5 — Trust & Activation Fixes
 * Run: node --test assets/js/features/wp5-trust-activation.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../../', import.meta.url);

async function read(rel) {
  return readFile(new URL(rel, root), 'utf8');
}

test('WP5: profile workspace never links legacy apps to 404.html', async () => {
  const profile = await read('assets/js/features/profile/profile.js');
  assert.equal(/viewUrl:\s*`404\.html`/.test(profile), false);
  assert.equal(/location\.href\s*=\s*`404\.html`/.test(profile), false);
  assert.match(profile, /workspace-view-btn--unavailable/);
  assert.match(profile, /linkedSpecs/);
  assert.match(profile, /spec-viewer\.html\?id=/);
});

test('WP5: free unapproved Overview edit is behind a reversible flag (default on)', async () => {
  const config = await read('assets/js/core/config.js');
  assert.match(config, /SPECIFYS_FREE_UNAPPROVED_OVERVIEW_EDIT/);
  assert.match(config, /SPECIFYS_FREE_UNAPPROVED_OVERVIEW_EDIT = true/);

  const viewer = await read('assets/js/features/spec-viewer/spec-viewer-main.js');
  assert.match(viewer, /isFreeUnapprovedOverviewEditEnabled/);
  assert.match(viewer, /canEditCurrentOverview/);
  assert.match(viewer, /trackOverviewEdited/);
  assert.match(viewer, /trackLockedEditClicked/);
  assert.match(viewer, /function handleLockedEditClick/);
  assert.equal((viewer.match(/function handleLockedEditClick\s*\(/g) || []).length, 1);
  assert.match(viewer, /Editing after full spec generation is available for PRO users only/);
  assert.match(viewer, /overviewApproved/);

  const schema = await read('assets/js/core/analytics-schema.js');
  assert.match(schema, /overview_edited:\s*\{[\s\S]*required:\s*\['spec_id'\]/);
  assert.match(schema, /locked_edit_clicked:\s*\{[\s\S]*optional:\s*\[[^\]]*feature/);
  assert.match(schema, /overviewApproved/);
  assert.match(schema, /hasProAccess/);
});

test('WP5: Team Collaboration claim removed from Pro paywall surfaces', async () => {
  const files = [
    'pages/pricing.html',
    'assets/js/paywall.js',
    'assets/js/pages/pricing.js',
    'assets/js/features/index/index.js',
    'backend/server/email-templates.js'
  ];
  for (const rel of files) {
    const src = await read(rel);
    assert.equal(src.includes('Team Collaboration'), false, `${rel} still mentions Team Collaboration`);
  }
});

test('WP5: homepage and pricing FAQ align on free unapproved Overview edit + Pro full-spec edit', async () => {
  const index = await read('index.html');
  const pricing = await read('pages/pricing.html');
  assert.equal(index.includes('purchased credits'), false);
  assert.match(pricing, /unapproved Overview for free/i);
  assert.match(pricing, /Unapproved overview only/);
  assert.equal(/450\+|550\+|70%\s*<\/p>\s*<p class="value-number-label">Fewer prompt iterations/s.test(index), false);
  assert.match(index, /REQ-###/);
  assert.match(index, /AGENTS\.md|Agent Pack/);
  assert.match(index, /Try Spec 2\.0 Live/);
});

test('WP5: How page copy matches actual overview edit behavior', async () => {
  const how = await read('pages/how.html');
  assert.equal(how.includes('versionable'), false);
  assert.equal(how.includes('iterate with feedback'), false);
  assert.match(how, /Visual Spec 2\.0/);
  assert.match(how, /\/pages\/spec-v2\.html/);
  assert.match(how, /\/pages\/workspace\.html\?demo=1/);
});
