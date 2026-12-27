import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const home = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');

test('homepage names the App Development Control Plane surfaces', () => {
  assert.match(home, /id="home-v2-demo"/);
  assert.match(home, /Create Your Free Spec in 60s/);
  assert.match(home, /Try Live Workspace — Free/);
  assert.match(home, /href="\/pages\/new-spec\.html"/);
  assert.match(home, /href="\/pages\/spec-v2\.html/);
  assert.match(home, /href="\/pages\/workspace\.html\?demo=1"/);
  assert.match(home, /SCR-###|REQ-###|TASK-###/);
  assert.match(home, /AGENTS\.md/);
  assert.match(home, /Turn your app idea into a living product spec in 60 seconds\./);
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

test('homepage compares bullets keep prose and code in one span', () => {
  assert.match(
    home,
    /hv-compare__check[\s\S]*?<span>Your developer or AI tool gets a clear brief \+ <code>AGENTS\.md<\/code> from the approved spec<\/span>/
  );
  assert.match(home, /Connects via Remote MCP \+ repo-root/);
  assert.match(home, /Reads compiled task prompts and acceptance criteria/);
  assert.match(home, /Runs bounded, spec-verified coding tasks/);
  assert.match(home, /cursor-claude-spec-workspace\.html/);
});
