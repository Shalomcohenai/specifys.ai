/**
 * Founder-facing spec codes: names first, machine ids second.
 * Codes stay available as small badges with a plain-English explanation.
 */

import { el, escapeHtml } from './dom.js?v=20261228c';

const KIND_BY_PREFIX = [
  ['SCR-', 'screen'],
  ['REQ-', 'requirement'],
  ['TASK-', 'task'],
  ['API-', 'api']
];

const KIND_NOUN = {
  screen: 'Screen',
  requirement: 'Requirement',
  task: 'Task',
  api: 'API'
};

/** @type {WeakSet<object>} */
const boundRoots = new WeakSet();

/**
 * @param {unknown} id
 * @returns {'screen'|'requirement'|'task'|'api'|null}
 */
export function codeKindFromId(id) {
  const value = String(id || '')
    .trim()
    .toUpperCase();
  for (const [prefix, kind] of KIND_BY_PREFIX) {
    if (value.startsWith(prefix)) return kind;
  }
  return null;
}

/**
 * @param {unknown} id
 * @returns {string|null}
 */
function parseCodeNumber(id) {
  const match = String(id || '')
    .trim()
    .match(/(\d+)/);
  if (!match) return null;
  return String(Number(match[1]));
}

/**
 * Plain-English explanation for a spec code.
 * @param {unknown} id
 * @returns {string}
 */
export function codeExplainText(id) {
  const kind = codeKindFromId(id);
  const noun = kind ? KIND_NOUN[kind] : 'Item';
  const num = parseCodeNumber(id);
  const subject = num != null ? `${noun} ${num}` : noun;
  return `${subject}. AI coding tools use this code to refer to it.`;
}

/**
 * Small secondary badge. Hover/focus reveals the tip; tap uses the button.
 * @param {unknown} id
 * @param {{ className?: string }} [opts]
 * @returns {string}
 */
export function renderCodeBadgeHtml(id, opts = {}) {
  const code = String(id || '').trim();
  const explain = codeExplainText(code);
  const extraClass = opts.className ? ` ${String(opts.className).trim()}` : '';
  return el(
    'button',
    {
      type: 'button',
      class: `s2-code-badge${extraClass}`,
      'data-testid': 'code-badge',
      'data-action': 'toggle-code-tip',
      tabindex: '0',
      title: explain,
      'aria-label': explain
    },
    [
      el('span', { class: 's2-code-badge__text' }, escapeHtml(code)),
      el('span', { class: 's2-code-tip', role: 'tooltip', 'aria-hidden': 'true' }, escapeHtml(explain))
    ]
  );
}

/**
 * Close every open code tip under root.
 * @param {ParentNode|Element|null|undefined} root
 * @param {Element|null} [except]
 */
function closeOpenTips(root, except = null) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  for (const badge of root.querySelectorAll('.s2-code-badge.is-open')) {
    if (badge !== except) badge.classList.remove('is-open');
  }
}

/**
 * Toggle `.is-open` on tap so the tip works on mobile. Click outside closes.
 * Safe to call more than once on the same root.
 * @param {ParentNode|Element|Document|null|undefined} root
 */
export function attachCodeTipBehavior(root) {
  if (!root || typeof root.addEventListener !== 'function') return;
  if (boundRoots.has(root)) return;
  boundRoots.add(root);

  root.addEventListener('click', (event) => {
    const target = event.target;
    const badge =
      target && typeof target.closest === 'function' ? target.closest('.s2-code-badge') : null;
    const scope = typeof root.contains === 'function' ? root : null;
    if (badge && (!scope || scope.contains(badge))) {
      const willOpen = !badge.classList.contains('is-open');
      closeOpenTips(root, badge);
      if (willOpen) badge.classList.add('is-open');
      else badge.classList.remove('is-open');
      return;
    }
    closeOpenTips(root);
  });

  const doc =
    root.ownerDocument ||
    (typeof document !== 'undefined' ? document : null);
  if (doc && doc !== root && typeof doc.addEventListener === 'function') {
    doc.addEventListener('click', (event) => {
      if (typeof root.contains === 'function' && root.contains(event.target)) return;
      closeOpenTips(root);
    });
  }

  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeOpenTips(root);
  });
}
