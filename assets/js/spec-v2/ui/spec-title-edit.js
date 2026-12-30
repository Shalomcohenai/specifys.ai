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

const PROTECTED_RENAME_KEY =
  /^(id|ids|code|codes|route|routes|path|paths|basePath|href|url|urls|endpoint|method|slug|key|schemaVersion|contentHash|presetId)$/i;

/** Same common one-word names as backend/server/spec-v2/app-naming.js on PR #136. */
const COMMON_WORD_APP_NAMES = new Set([
  'app', 'book', 'books', 'task', 'tasks', 'home', 'user', 'users', 'team', 'teams',
  'plan', 'plans', 'flow', 'flows', 'note', 'notes', 'list', 'lists', 'page', 'pages',
  'screen', 'screens', 'order', 'orders', 'pass', 'passes', 'class', 'classes',
  'board', 'inbox', 'profile', 'account', 'accounts', 'setting', 'settings',
  'dashboard', 'calendar', 'checkout', 'payment', 'payments', 'message', 'messages',
  'alert', 'alerts', 'report', 'reports', 'search', 'help', 'support', 'admin',
  'owner', 'owners', 'client', 'clients', 'customer', 'customers', 'deal', 'deals',
  'lead', 'leads', 'core', 'main', 'new', 'open', 'view', 'edit', 'save', 'start',
  'next', 'back', 'data', 'api', 'job', 'jobs', 'shift', 'shifts'
]);

const SUBJECT_PATHS =
  /^(title|overview\.appName|overview\.oneLiner|overview\.valueProposition|brief\.vision|brief\.coreValue|brief\.valueProposition|gtm\.oneLiner|goToMarket\.positioning)$/;

/**
 * @param {string} name
 */
export function isCommonWordName(name) {
  const tokens = String(name || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return tokens.length === 1 && COMMON_WORD_APP_NAMES.has(tokens[0]);
}

/**
 * @param {string} path
 */
function pathIsAppNameField(path) {
  if (SUBJECT_PATHS.test(path) || path === 'title' || path === 'overview.appName') return true;
  return /\.label$/.test(path) || /\.name$/.test(path) || path === 'label' || path === 'name';
}

/**
 * Ids, codes, and routes keep their stored values when the preview is renamed.
 * @param {string} key
 */
export function isProtectedRenameKey(key) {
  const name = String(key || '');
  if (!name) return false;
  if (PROTECTED_RENAME_KEY.test(name)) return true;
  return /(?:Id|Ids|Code|Codes)$/.test(name);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function looksCapitalizedToken(token) {
  return /^[A-Z]/.test(String(token || ''));
}

/**
 * Replace clear mid-copy product mentions of a common one-word app name.
 * Leaves ordinary English and Title Case phrases alone when unsure.
 * @param {string} text
 * @param {string} oldName
 * @param {string} newName
 */
function replaceCommonWordProductMentions(text, oldName, newName) {
  const source = String(text ?? '');
  const from = String(oldName || '');
  const to = String(newName || '');
  if (!source || !from || from === to) return source;
  const pattern = new RegExp(`(^|[^A-Za-z0-9])(${escapeRegExp(from)})(?=$|[^A-Za-z0-9])`, 'g');
  return source.replace(pattern, (match, lead, _name, offset) => {
    const nameStart = offset + lead.length;
    const before = source.slice(0, nameStart);
    const after = source.slice(nameStart + from.length);
    if (nameStart === 0) return match;
    if (/[.!?]\s*$/.test(before)) return match;
    if (/(?:^|\n)\s*$/.test(before)) return match;
    const prevToken = (before.match(/([A-Za-z0-9+]+)[^A-Za-z0-9]*$/) || [])[1];
    const nextToken = (after.match(/^[^A-Za-z0-9]*([A-Za-z0-9+]+)/) || [])[1];
    if (looksCapitalizedToken(prevToken) || looksCapitalizedToken(nextToken)) return match;
    return `${lead}${to}`;
  });
}

/**
 * Replace the old app name only as a whole phrase, exact case.
 * Common one-word names only replace mentions that are clearly the product.
 * @param {string} text
 * @param {string} oldName
 * @param {string} newName
 */
export function replaceAppNamePhrase(text, oldName, newName) {
  const source = String(text ?? '');
  const from = String(oldName || '');
  const to = String(newName || '');
  if (!from || from === to || !source.includes(from)) return source;
  if (isCommonWordName(from)) return replaceCommonWordProductMentions(source, from, to);
  const pattern = new RegExp(`(^|[^A-Za-z0-9])(${escapeRegExp(from)})(?=$|[^A-Za-z0-9])`, 'g');
  return source.replace(pattern, (_, lead) => `${lead}${to}`);
}

/**
 * @param {string} text
 * @param {string} path
 * @param {string} oldName
 * @param {string} newName
 */
function rewriteRenameField(text, path, oldName, newName) {
  if (path === 'title' || path === 'overview.appName') return newName;
  if (!isCommonWordName(oldName)) return replaceAppNamePhrase(text, oldName, newName);
  if (String(text).trim() === oldName && pathIsAppNameField(path)) return newName;
  if (SUBJECT_PATHS.test(path)) {
    const leading = new RegExp(`^${escapeRegExp(oldName)}\\b`);
    if (leading.test(text)) return text.replace(leading, newName);
  }
  return replaceAppNamePhrase(text, oldName, newName);
}

/**
 * Walk preview text fields and swap the old name. Leaves ids, codes, and routes alone.
 * @param {unknown} value
 * @param {string} oldName
 * @param {string} newName
 * @param {string} [key]
 * @param {string} [path]
 */
function rewritePreviewText(value, oldName, newName, key = '', path = '') {
  if (isProtectedRenameKey(key)) return value;
  if (typeof value === 'string') return rewriteRenameField(value, path, oldName, newName);
  if (Array.isArray(value)) {
    return value.map((item, index) =>
      rewritePreviewText(item, oldName, newName, key, `${path}[${index}]`)
    );
  }
  if (value && typeof value === 'object') {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [childKey, child] of Object.entries(value)) {
      const childPath = path ? `${path}.${childKey}` : childKey;
      out[childKey] = rewritePreviewText(child, oldName, newName, childKey, childPath);
    }
    return out;
  }
  return value;
}

/**
 * Return a new spec with the renamed app. Does not mutate the input.
 * Preview text fields swap the old name as a whole phrase.
 * @param {object|null|undefined} spec
 * @param {string} newName
 * @returns {object}
 */
export function applyLocalRename(spec, newName) {
  const source = spec && typeof spec === 'object' ? spec : {};
  const oldName = displayAppName(source);
  const nextName = String(newName ?? '').trim() || oldName;
  const rewritten =
    oldName && oldName !== nextName && oldName !== 'Untitled Spec'
      ? rewritePreviewText(source, oldName, nextName)
      : { ...source };
  const overview = {
    ...(rewritten.overview && typeof rewritten.overview === 'object' ? rewritten.overview : {}),
    appName: nextName
  };
  const metadata = {
    ...(rewritten.metadata && typeof rewritten.metadata === 'object' ? rewritten.metadata : {}),
    nameSuggested: false
  };

  return {
    ...rewritten,
    title: nextName,
    overview,
    metadata,
    nameSuggested: false
  };
}
