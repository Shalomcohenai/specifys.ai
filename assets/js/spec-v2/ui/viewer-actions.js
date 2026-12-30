/**
 * Spec Viewer action row — left-aligned toolbar distinct from the tab strip.
 * Replaces the old quick-add bar and the right-stuck Create/Share/Quick-add cluster.
 */

import { escapeHtml } from './dom.js?v=20261228c';

const CREATE_HREF = '/pages/new-spec.html';

/**
 * @param {string} [mode]
 * @returns {boolean}
 */
export function canEditSpec(mode) {
  return mode === 'preview' || mode === 'saved';
}

/**
 * @param {string} [mode]
 * @returns {boolean}
 */
export function showCreateOwnSpec(mode) {
  return mode === 'example' || mode === 'share';
}

/**
 * @param {{
 *   mode?: 'preview'|'example'|'saved'|'share',
 *   canEdit?: boolean,
 *   showCreateOwn?: boolean,
 *   showShare?: boolean,
 *   shareBusy?: boolean,
 *   addMenuOpen?: boolean
 * }} [opts]
 * @returns {string}
 */
export function renderViewerActionsHtml(opts = {}) {
  const mode = opts.mode;
  const canEdit = opts.canEdit ?? canEditSpec(mode);
  const showCreateOwn = opts.showCreateOwn ?? showCreateOwnSpec(mode);
  const showShare = opts.showShare ?? mode !== 'share';
  const shareBusy = Boolean(opts.shareBusy);
  const addMenuOpen = Boolean(opts.addMenuOpen);

  const parts = [
    `<div class="s2-viewer-actions" data-testid="viewer-actions" role="toolbar" aria-label="${escapeHtml('Spec actions')}">`
  ];

  if (showCreateOwn) {
    parts.push(
      `<a class="s2-viewer-actions__create" href="${escapeHtml(CREATE_HREF)}" data-testid="create-own-spec" data-action="create-own-spec">${escapeHtml('Create Your Own Spec')}</a>`
    );
  }

  if (canEdit) {
    const expanded = addMenuOpen ? 'true' : 'false';
    const hiddenAttr = addMenuOpen ? '' : ' hidden';
    parts.push(`<div class="s2-add-menu" data-testid="add-menu">`);
    parts.push(
      `<button type="button" class="s2-btn s2-btn-ghost s2-viewer-actions__btn s2-viewer-actions__btn--menu" data-action="toggle-add-menu" data-testid="add-menu-toggle" aria-haspopup="menu" aria-expanded="${expanded}" aria-controls="s2-add-menu-panel"><span class="s2-viewer-actions__plus" aria-hidden="true">+</span>${escapeHtml('Add')}<span class="s2-viewer-actions__caret" aria-hidden="true"></span></button>`
    );
    parts.push(
      `<div id="s2-add-menu-panel" class="s2-add-menu__panel" role="menu"${hiddenAttr} data-testid="add-menu-panel">`
    );
    parts.push(
      `<button type="button" role="menuitem" data-action="open-add-screen" data-testid="add-menu-screen">${escapeHtml('Screen')}</button>`
    );
    parts.push(
      `<button type="button" role="menuitem" data-action="open-add-integration" data-testid="add-menu-integration">${escapeHtml('Integration')}</button>`
    );
    parts.push(
      `<button type="button" role="menuitem" data-action="open-add-feature" data-testid="add-menu-feature">${escapeHtml('Feature')}</button>`
    );
    parts.push(`</div></div>`);
  }

  if (showShare) {
    const disabledAttr = shareBusy ? ' disabled' : '';
    const shareLabel = shareBusy ? 'Sharing…' : 'Share';
    parts.push(
      `<button type="button" class="s2-btn s2-btn-ghost s2-viewer-actions__btn" data-action="share-link" data-testid="subheader-share-link"${disabledAttr}>${escapeHtml(shareLabel)}</button>`
    );
  }

  parts.push(
    `<button type="button" class="s2-btn s2-btn-ghost s2-viewer-actions__btn" data-action="open-tour" data-testid="how-this-works">${escapeHtml('How this works')}</button>`
  );
  parts.push(`</div>`);

  return parts.join('');
}
