import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('the homepage mounts the Spec 2.0 walkthrough and home-v2 styles', async () => {
  const html = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../../css/home-v2/home-v2.css', import.meta.url), 'utf8');
  assert.match(html, /id="home-v2-demo"/);
  assert.match(html, /assets\/js\/home-v2\/home-v2\.js/);
  assert.match(css, /\.hv-demo-tab/);
  assert.match(css, /\.hv-hero/);
});
