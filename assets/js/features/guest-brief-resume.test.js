import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';

const indexJs = fs.readFileSync(new URL('./index/index.js', import.meta.url), 'utf8');
const briefJs = fs.readFileSync(new URL('./planning/living-brief.js', import.meta.url), 'utf8');
const home = fs.readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');

test('the guest brief is stored from the captured text before it is cleared', () => {
  const saveAt = indexJs.indexOf("localStorage.setItem('pendingGuestBrief'");
  const deleteAt = indexJs.indexOf('delete window.planningText');
  assert.ok(saveAt > 0);
  assert.ok(deleteAt > saveAt);
  assert.match(indexJs, /planningText: planningText \|\| null/);
  assert.match(indexJs, /messages: messages/);
  assert.match(indexJs, /scheduleGuestBriefRestore/);
  assert.match(briefJs, /restore: restoreLivingBrief/);
});

test('the homepage sends visitors into Spec 2.0 and Workspace demo', () => {
  assert.match(home, /Try Spec 2\.0 Live/);
  assert.match(home, /\/pages\/spec-v2\.html/);
  assert.match(home, /\/pages\/workspace\.html\?demo=1/);
});

test('resume loads the idle brief script and does not give up after a fixed retry cap', () => {
  assert.match(indexJs, /function whenLivingBriefReady\(/);
  assert.match(indexJs, /ensureIdleScripts\(\)/);
  assert.doesNotMatch(indexJs, /\(attempt \|\| 0\) < 20/);
  assert.doesNotMatch(indexJs, /\(attempt \|\| 0\) < 30/);
  assert.match(briefJs, /document\.readyState === 'loading'/);
  assert.match(briefJs, /maybeInitLivingBrief/);
});
