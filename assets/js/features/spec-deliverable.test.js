import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const home = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');

test('homepage names the Spec 2.0 + Workspace cutover surfaces', () => {
  assert.match(home, /id="home-v2-demo"/);
  assert.match(home, /Try Spec 2\.0 Live/);
  assert.match(home, /href="\/pages\/spec-v2\.html"/);
  assert.match(home, /href="\/pages\/workspace\.html\?demo=1"/);
  assert.match(home, /REQ-###/);
  assert.match(home, /Agent Pack|AGENTS\.md/);
  assert.doesNotMatch(home, /each stage is a section/);
  assert.doesNotMatch(home, /You do not fill out a form first/);
});

test('homepage introduces the interactive walkthrough before examples', () => {
  const demoAt = home.indexOf('id="home-v2-demo"');
  const examplesAt = home.indexOf('id="example-specs"');
  assert.ok(demoAt > 0);
  assert.ok(examplesAt > demoAt);
  assert.match(home, /Interactive product walkthrough/);
});
