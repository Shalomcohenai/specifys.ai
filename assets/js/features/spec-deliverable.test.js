import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const home = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');

test('homepage names the App Development Control Plane surfaces', () => {
  assert.match(home, /id="home-v2-demo"/);
  assert.match(home, /Try Live Workspace — Free/);
  assert.match(home, /href="\/pages\/spec-v2\.html/);
  assert.match(home, /href="\/pages\/workspace\.html\?demo=1"/);
  assert.match(home, /SCR-###|REQ-###|TASK-###/);
  assert.match(home, /AGENTS\.md/);
  assert.match(home, /Manage your app's development — from idea to shipped code\./);
  assert.doesNotMatch(home, /each stage is a section/);
  assert.doesNotMatch(home, /You do not fill out a form first/);
});

test('homepage introduces the live demo before pricing', () => {
  const demoAt = home.indexOf('id="home-v2-demo"');
  const pricingAt = home.indexOf('id="pricing"');
  assert.ok(demoAt > 0);
  assert.ok(pricingAt > demoAt);
  assert.match(home, /Click through a real app in development/);
  assert.match(home, /data-home-section="7"/);
});
