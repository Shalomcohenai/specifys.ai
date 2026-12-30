/**
 * Suggested app name + inline rename UI for the Spec Viewer title.
 * Compact: name + small pencil; no long chip or separate "Change name" button.
 */

import { escapeHtml } from './dom.js?v=20261228c';

/**
 * @param {object|null|undefined} spec
 * @returns {boolean}
 */
export function isNameSuggested(spec) {
  return Boolean(spec?.metadata?.nameSuggested || spec?.nameSuggested || spec?.meta?.nameSuggested);
}

/**
 * @param {object|null|undefined} spec
 * @returns {string}
 */
export function displayAppName(spec) {
  const fromOverview = spec?.overview?.appName;
  if (fromOverview != null && String(fromOverview).trim()) return String(fromOverview);
  const fromTitle = spec?.title;
  if (fromTitle != null && String(fromTitle).trim()) return String(fromTitle);
  return 'Untitled Spec';
}

/**
 * @param {object|null|undefined} spec
 * @param {{ canRename?: boolean, editing?: boolean, draft?: string }} [opts]
 * @returns {string}
 */
export function renderSpecTitleHtml(spec, opts = {}) {
  const canRename = Boolean(opts.canRename);
  const editing = Boolean(opts.editing) && canRename;
  const suggested = isNameSuggested(spec);
  const name = displayAppName(spec);
  const draft = opts.draft != null ? String(opts.draft) : name;

  const parts = [
    `<div class="s2-title-edit" data-testid="spec-title-edit" data-name-suggested="${suggested ? 'true' : 'false'}">`
  ];

  if (editing) {
    parts.push(
      `<input type="text" class="s2-title-edit__input" data-testid="rename-input" value="${escapeHtml(draft)}" aria-label="${escapeHtml('App name')}" />`
    );
    parts.push(
      `<button type="button" class="s2-btn s2-btn-primary s2-title-edit__save" data-action="commit-rename" data-testid="commit-rename">${escapeHtml('Save')}</button>`
    );
    parts.push(
      `<button type="button" class="s2-btn s2-btn-ghost s2-title-edit__cancel" data-action="cancel-rename" data-testid="cancel-rename">${escapeHtml('Cancel')}</button>`
    );
  } else {
    parts.push(
      `<span class="s2-title-edit__name" data-role="spec-title">${escapeHtml(name)}</span>`
    );
    if (canRename) {
      const tip = suggested ? 'Suggested name — tap to rename' : 'Rename app';
      parts.push(
        `<button type="button" class="s2-title-edit__pencil" data-action="start-rename" data-testid="start-rename" aria-label="${escapeHtml(tip)}" title="${escapeHtml(tip)}"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm14.06-9.94l-3.75-3.75 1.83-1.83a1 1 0 0 1 1.41 0l2.51 2.51a1 1 0 0 1 0 1.41l-1.99 1.66z"/></svg></button>`
      );
    }
  }

  parts.push(`</div>`);
  return parts.join('');
}

/**
 * Return a new spec with the renamed app. Does not mutate the input.
 * @param {object|null|undefined} spec
 * @param {string} newName
 * @returns {object}
 */
export function applyLocalRename(spec, newName) {
  const source = spec && typeof spec === 'object' ? spec : {};
  const nextName = String(newName ?? '').trim() || displayAppName(source);
  const overview = {
    ...(source.overview && typeof source.overview === 'object' ? source.overview : {}),
    appName: nextName
  };
  const metadata = {
    ...(source.metadata && typeof source.metadata === 'object' ? source.metadata : {}),
    nameSuggested: false
  };

  return {
    ...source,
    title: nextName,
    overview,
    metadata,
    nameSuggested: false
  };
}
