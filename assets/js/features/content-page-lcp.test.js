import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('auth drops duplicate stylesheets and defers analytics without deferring config', async () => {
  const auth = await readFile(new URL('../../../pages/auth.html', import.meta.url), 'utf8');
  assert.match(auth, /href="\/assets\/css\/main-compiled\.css"/);
  assert.match(auth, /href="\/assets\/css\/pages\/auth\.css"/);
  assert.doesNotMatch(auth, /components\/buttons\.css/);
  assert.doesNotMatch(auth, /utilities\/display\.css/);
  assert.doesNotMatch(auth, /utilities\/text\.css/);
  assert.doesNotMatch(auth, /utilities\/spacing\.css/);
  assert.match(auth, /<script src="\/assets\/js\/core\/config\.js"><\/script>/);
  assert.match(auth, /<script defer src="\/assets\/js\/services\/analytics-tracker\.js"><\/script>/);
  assert.match(auth, /<script defer src="\/assets\/js\/ga4-wrapper\.js"><\/script>/);
  assert.match(auth, /<script src="\/assets\/js\/credits-config\.js"><\/script>/);
});

test('how and why defer Firebase the same way the homepage already does', async () => {
  const how = await readFile(new URL('../../../pages/how.html', import.meta.url), 'utf8');
  const why = await readFile(new URL('../../../pages/why.html', import.meta.url), 'utf8');
  assert.match(how.slice(0, 400), /defer_firebase:\s*true/);
  assert.match(why.slice(0, 500), /defer_firebase:\s*true/);
});

test('the tools map preloads the bundle and tools data with the same cache key', async () => {
  const map = await readFile(new URL('../../../tools/map/vibe-coding-tools-map.html', import.meta.url), 'utf8');
  const head = await readFile(new URL('../../../_includes/head.html', import.meta.url), 'utf8');
  assert.match(map.slice(0, 400), /preload_extra_js:\s*true/);
  assert.match(map.slice(0, 500), /preload_fetch:/);
  assert.match(map, /\/tools\/map\/tools\.json/);
  assert.match(head, /preload_extra_js and page\.extra_js/);
  assert.match(head, /as="script"/);
  assert.match(head, /as="fetch" crossorigin/);
  assert.match(head, /js \| relative_url \}\}\?v=\{\{ asset_v \}\}/);
});
