import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('the homepage mounts the control-plane demo and home-v2 styles', async () => {
  const html = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../../css/home-v2/home-v2.css', import.meta.url), 'utf8');
  assert.match(html, /id="home-v2-demo"/);
  assert.match(html, /assets\/js\/home-v2\/home-v2\.js/);
  assert.match(html, /Manage your app's development —/);
  assert.match(html, /from idea to/);
  assert.match(html, /shipped code\./);
  assert.match(html, /data-home-section="7"/);
  assert.match(html, /data-control-plane/);
  assert.match(html, /data-breakdown/);
  assert.match(html, /Your App Idea/);
  assert.match(html, /Subsystem|Requirements &amp; Flows|Screens &amp; UI Map/);
  assert.match(css, /\.hv-demo-tab/);
  assert.match(css, /\.hv-demo-select/);
  assert.match(css, /\.hv-hero/);
  assert.match(css, /\.hv-breakdown/);
  assert.match(css, /\.hv-bd-sub/);
  assert.match(css, /text-align:\s*center/);
  assert.match(css, /margin-bottom:\s*20px/);
  assert.doesNotMatch(css, /#ff6b35|#f97316|#ea580c/i);
});
