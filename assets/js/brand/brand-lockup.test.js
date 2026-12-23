import test from 'node:test';
import assert from 'node:assert/strict';
import { brandLockupHtml, homeNavLinkHtml, BRAND_HOME_ARIA } from './brand-lockup.js';

test('brandLockupHtml links to / with Back to Home aria-label and SVG mark', () => {
  const html = brandLockupHtml({ className: 'ws-brand-lockup', testId: 'workspace-brand' });
  assert.match(html, /href="\/"/);
  assert.match(html, new RegExp(`aria-label="${BRAND_HOME_ARIA.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
  assert.match(html, /data-testid="workspace-brand"/);
  assert.match(html, /class="brand-lockup ws-brand-lockup"/);
  assert.match(html, /<svg class="brand-mark"/);
  assert.match(html, /Specifys<span class="brand-ai">\.AI<\/span>/);
});

test('homeNavLinkHtml renders an explicit Home control to /', () => {
  const html = homeNavLinkHtml({ className: 'ws-home-link', testId: 'workspace-home-link' });
  assert.match(html, /href="\/"/);
  assert.match(html, /data-testid="workspace-home-link"/);
  assert.match(html, /aria-label="Back to Home"/);
  assert.match(html, /← Home/);
  assert.match(html, /class="app-home-link ws-home-link"/);
});
