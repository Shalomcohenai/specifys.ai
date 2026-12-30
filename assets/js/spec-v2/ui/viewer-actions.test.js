import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canEditSpec,
  renderViewerActionsHtml,
  showCreateOwnSpec
} from './viewer-actions.js';

test('canEditSpec is true only for preview and saved', () => {
  assert.equal(canEditSpec('preview'), true);
  assert.equal(canEditSpec('saved'), true);
  assert.equal(canEditSpec('example'), false);
  assert.equal(canEditSpec('share'), false);
  assert.equal(canEditSpec(undefined), false);
});

test('showCreateOwnSpec is true only for example and share', () => {
  assert.equal(showCreateOwnSpec('example'), true);
  assert.equal(showCreateOwnSpec('share'), true);
  assert.equal(showCreateOwnSpec('preview'), false);
  assert.equal(showCreateOwnSpec('saved'), false);
});

test('preview row shows Add, Share, and How this works', () => {
  const html = renderViewerActionsHtml({
    mode: 'preview',
    canEdit: true,
    showCreateOwn: false,
    showShare: true
  });
  assert.match(html, /data-testid="viewer-actions"/);
  assert.match(html, /role="toolbar"/);
  assert.match(html, /aria-label="Spec actions"/);
  assert.match(html, /data-testid="add-menu-toggle"/);
  assert.match(html, /data-action="toggle-add-menu"/);
  assert.match(html, /data-testid="add-menu-toggle"/);
  assert.match(html, /\+[\s\S]*Add/);
  assert.match(html, /data-testid="add-menu-screen"/);
  assert.match(html, /data-action="open-add-screen"/);
  assert.match(html, /data-testid="add-menu-integration"/);
  assert.match(html, /data-action="open-add-integration"/);
  assert.match(html, /data-testid="add-menu-feature"/);
  assert.match(html, /data-action="open-add-feature"/);
  assert.match(html, /data-testid="subheader-share-link"/);
  assert.match(html, />Share</);
  assert.match(html, /data-testid="how-this-works"/);
  assert.match(html, />How this works</);
  assert.doesNotMatch(html, /data-testid="create-own-spec"/);
  assert.doesNotMatch(html, /Ask AI/);
  assert.doesNotMatch(html, /\+ Add Screen/);
  assert.doesNotMatch(html, /Share Link/);
  assert.doesNotMatch(html, /\+ Create/);
});

test('saved row matches preview edit actions', () => {
  const html = renderViewerActionsHtml({
    mode: 'saved',
    canEdit: true,
    showCreateOwn: false,
    showShare: true
  });
  assert.match(html, /data-testid="add-menu"/);
  assert.match(html, /data-testid="subheader-share-link"/);
  assert.doesNotMatch(html, /Create Your Own Spec/);
});

test('example row shows Create Your Own Spec without Add', () => {
  const html = renderViewerActionsHtml({
    mode: 'example',
    canEdit: false,
    showCreateOwn: true,
    showShare: true
  });
  assert.match(html, /data-testid="create-own-spec"/);
  assert.match(html, /href="\/pages\/new-spec.html"/);
  assert.match(html, />Create Your Own Spec</);
  assert.match(html, /data-testid="subheader-share-link"/);
  assert.match(html, /data-testid="how-this-works"/);
  assert.doesNotMatch(html, /data-testid="add-menu"/);
  assert.doesNotMatch(html, /\+ Create Your Own Spec/);
});

test('share row shows Create Your Own Spec and hides Share', () => {
  const html = renderViewerActionsHtml({
    mode: 'share',
    canEdit: false,
    showCreateOwn: true,
    showShare: false
  });
  assert.match(html, /data-testid="create-own-spec"/);
  assert.match(html, /data-testid="how-this-works"/);
  assert.doesNotMatch(html, /data-testid="subheader-share-link"/);
  assert.doesNotMatch(html, /data-testid="add-menu"/);
});

test('add menu open state sets aria-expanded and reveals the panel', () => {
  const closed = renderViewerActionsHtml({
    mode: 'preview',
    canEdit: true,
    showCreateOwn: false,
    showShare: true,
    addMenuOpen: false
  });
  assert.match(closed, /aria-expanded="false"/);
  assert.match(closed, /data-testid="add-menu-panel"[^>]*hidden|hidden[^>]*data-testid="add-menu-panel"/);

  const open = renderViewerActionsHtml({
    mode: 'preview',
    canEdit: true,
    showCreateOwn: false,
    showShare: true,
    addMenuOpen: true
  });
  assert.match(open, /aria-expanded="true"/);
  assert.match(open, /aria-controls="s2-add-menu-panel"/);
  assert.match(open, /id="s2-add-menu-panel"/);
  assert.doesNotMatch(open, /id="s2-add-menu-panel"[^>]*hidden/);
});

test('shareBusy disables the Share button', () => {
  const html = renderViewerActionsHtml({
    mode: 'preview',
    canEdit: true,
    showCreateOwn: false,
    showShare: true,
    shareBusy: true
  });
  assert.match(html, /data-testid="subheader-share-link"[^>]*disabled|disabled[^>]*data-testid="subheader-share-link"/);
  assert.match(html, /Sharing…/);
});

test('mode fallbacks derive flags when callers omit them', () => {
  const preview = renderViewerActionsHtml({ mode: 'preview' });
  assert.match(preview, /data-testid="add-menu"/);
  assert.doesNotMatch(preview, /data-testid="create-own-spec"/);

  const share = renderViewerActionsHtml({ mode: 'share' });
  assert.match(share, /data-testid="create-own-spec"/);
  assert.doesNotMatch(share, /data-testid="subheader-share-link"/);
});
