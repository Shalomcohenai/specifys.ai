import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';

const skip = fs.readFileSync(new URL('../../css/core/_base.scss', import.meta.url), 'utf8');
const auth = fs.readFileSync(new URL('../../../pages/auth.html', import.meta.url), 'utf8');
const pricing = fs.readFileSync(new URL('../../../pages/pricing.html', import.meta.url), 'utf8');
const specFlow = fs.readFileSync(new URL('./spec-flow-feedback.js', import.meta.url), 'utf8');
const specV2Page = fs.readFileSync(new URL('../../../pages/spec-v2.html', import.meta.url), 'utf8');

test('the skip link uses teal that clears 4.5:1 with white', () => {
  const rule = skip.slice(skip.indexOf('.skip-to-main {'), skip.indexOf('.skip-to-main:focus'));
  assert.match(rule, /background:\s*#0F7A6C/);
  assert.doesNotMatch(rule, /#FF6B35/);
  assert.doesNotMatch(rule, /#B33A00/);
});

test('auth is indexable and button names match their visible labels', () => {
  assert.match(auth, /meta name="robots" content="index, follow"/);
  assert.match(auth, /meta name="description"/);
  assert.match(auth, />\s*Continue with Google\s*</);
  assert.doesNotMatch(auth, /aria-label="Continue with Google authentication"/);
  assert.doesNotMatch(auth, /aria-label="Subscribe to newsletter/);
});

test('pricing compares Free and Pro at the existing price', () => {
  assert.match(pricing, /Free and Pro/);
  assert.match(pricing, /\$1\.99\/mo/);
  assert.match(pricing, /Workspace v2/);
  assert.match(pricing, /IDE MCP sync/);
  assert.match(pricing, /Database Design/);
  assert.match(pricing, /Export to Cursor/);
  assert.match(pricing, /Unlimited specifications/);
  assert.match(pricing, /1 spec/);
  assert.match(pricing, /Free includes 1 Spec 2\.0/);
  assert.equal((pricing.match(/\$\d+\.\d+/g) || []).every((price) => price === '$1.99'), true);
});

test('spec flow copy states honest generation time', () => {
  assert.match(specFlow, /about 3 to 5 minutes/);
});

test('Spec 2.0 page is the canonical viewer shell', () => {
  assert.match(specV2Page, /Spec 2\.0/);
  assert.match(specV2Page, /spec-v2\.html/);
});
