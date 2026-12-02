import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (entry.name.endsWith('.html')) acc.push(full);
  }
  return acc;
}

function bodyAfterFrontMatter(html) {
  if (!html.startsWith('---')) return html;
  const end = html.indexOf('\n---', 3);
  return end === -1 ? html : html.slice(end + 4);
}

test('default layout has one skip link before the only main landmark', () => {
  const layout = fs.readFileSync('_layouts/default.html', 'utf8');
  const skipAt = layout.indexOf('class="skip-to-main"');
  const mainAt = layout.indexOf('<main id="main-content"');
  assert.ok(skipAt > -1 && mainAt > skipAt);
  assert.equal(layout.match(/<main[\s>]/g).length, 1);
  assert.equal(layout.match(/id="main-content"/g).length, 1);
});

test('pages that use the default layout do not add a second main', () => {
  const files = walk('pages').filter((file) => {
    const html = fs.readFileSync(file, 'utf8');
    return html.startsWith('---') && /\nlayout:\s*default\b/.test(html.slice(0, 400));
  });
  assert.ok(files.length > 20);
  for (const file of files) {
    const body = bodyAfterFrontMatter(fs.readFileSync(file, 'utf8'));
    assert.doesNotMatch(body, /<main[\s>]/, file);
    assert.doesNotMatch(body, /id="main-content"/, file);
  }
});

test('the homepage skip link is the layout link, not a second one inside the hero', () => {
  const home = fs.readFileSync('index.html', 'utf8');
  assert.match(home, /\nlayout:\s*default\b/);
  assert.equal(bodyAfterFrontMatter(home).includes('skip-to-main'), false);
});

test('tools map subscribe control clears 4.5:1 and the compare table is named', () => {
  const map = fs.readFileSync('tools/map/vibe-coding-tools-map.html', 'utf8');
  const rule = map.slice(map.indexOf('.newsletter-container form button[type="submit"]'), map.indexOf('.newsletter-container button.loading'));
  assert.match(rule, /background:\s*#B33A00/);
  assert.match(rule, /min-height:\s*44px/);
  assert.doesNotMatch(rule, /#FF6B35/);
  const pricing = fs.readFileSync('pages/pricing.html', 'utf8');
  assert.match(pricing, /class="plan-compare-scroll"[^>]*aria-label="Free vs Pro feature comparison, scroll horizontally"/);
});

test('standalone admin academy documents keep their only main', () => {
  const files = [
    'pages/admin/academy/index.html',
    'pages/admin/academy/edit-guide.html',
    'pages/admin/academy/new-guide.html',
    'pages/admin/academy/new-category.html',
  ];
  for (const file of files) {
    const html = fs.readFileSync(file, 'utf8');
    assert.equal(html.startsWith('<!DOCTYPE html>'), true, file);
    assert.equal((html.match(/<main[\s>]/g) || []).length, 1, file);
  }
});
