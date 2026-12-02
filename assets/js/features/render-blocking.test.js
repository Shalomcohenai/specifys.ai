import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('compiled CSS stays blocking, duplicate sheets are omitted, and cache is not immutable for missing hashes', async () => {
  const head = await readFile(new URL('../../../_includes/head.html', import.meta.url), 'utf8');
  const vercel = JSON.parse(await readFile(new URL('../../../vercel.json', import.meta.url), 'utf8'));
  const home = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
  const spec = await readFile(new URL('../../../pages/spec-viewer.html', import.meta.url), 'utf8');

  assert.match(head, /<link rel="stylesheet" href="\{\{ '\/assets\/css\/main-compiled\.css' \| relative_url \}\}">/);
  assert.doesNotMatch(head, /main-compiled\.css[^>]*media="print"/);
  assert.doesNotMatch(head, /critical-shell/);
  assert.doesNotMatch(head, /components\/buttons\.css/);
  assert.doesNotMatch(head, /utilities\/display\.css/);
  assert.doesNotMatch(head, /css-monitor\.js/);
  assert.doesNotMatch(head, /security-utils\.js/);
  assert.match(head, /needs_ui_components/);
  assert.match(home, /needs_ui_components:\s*true/);
  assert.match(spec, /needs_mermaid:\s*true/);
  assert.match(spec, /needs_geo:\s*true/);

  const cacheValues = vercel.headers.flatMap((rule) => rule.headers.filter((header) => header.key === 'Cache-Control').map((header) => header.value));
  assert.equal(cacheValues.some((value) => value.includes('immutable')), false);
  assert.equal(cacheValues.some((value) => value.includes('/assets/dist')), false);
  assert.ok(cacheValues.includes('public, max-age=86400, stale-while-revalidate=604800'));
  assert.ok(vercel.headers.some((rule) => rule.headers.some((header) => header.key === 'X-Content-Type-Options')));
});
