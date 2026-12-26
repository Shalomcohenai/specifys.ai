/**
 * Safe DOM helpers for Spec 2.0 UI — escape-first, zero XSS.
 */

/** @param {unknown} value */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** @param {unknown} value */
export function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

/**
 * @param {string} tag
 * @param {Record<string, string|boolean|null|undefined>} [attrs]
 * @param {string|string[]} [children]
 */
export function el(tag, attrs = {}, children = '') {
  const parts = [`<${tag}`];
  for (const [key, raw] of Object.entries(attrs)) {
    if (raw == null || raw === false) continue;
    if (raw === true) {
      parts.push(` ${key}`);
      continue;
    }
    parts.push(` ${key}="${escapeAttr(raw)}"`);
  }
  const voidTags = new Set(['img', 'input', 'br', 'hr', 'meta', 'link']);
  if (voidTags.has(tag)) {
    parts.push(' />');
    return parts.join('');
  }
  const body = Array.isArray(children) ? children.join('') : children;
  parts.push('>');
  parts.push(body);
  parts.push(`</${tag}>`);
  return parts.join('');
}

/**
 * @param {ParentNode|Element|null|undefined} root
 * @param {string} selector
 */
export function qs(root, selector) {
  if (!root || typeof root.querySelector !== 'function') return null;
  return root.querySelector(selector);
}

/**
 * @param {ParentNode|Element|null|undefined} root
 * @param {string} selector
 */
export function qsa(root, selector) {
  if (!root || typeof root.querySelectorAll !== 'function') return [];
  return Array.from(root.querySelectorAll(selector));
}

/**
 * Replace container contents with trusted HTML produced by escape-aware builders.
 * @param {Element|null|undefined} container
 * @param {string} html
 */
export function setHtml(container, html) {
  if (!container) return;
  container.innerHTML = html;
}

/** @type {WeakMap<object, string>} */
const lastSlotHtml = new WeakMap();

/**
 * Like setHtml, but leaves the existing nodes in place when the markup is unchanged,
 * so repeated paints never detach banners, open menus, or focused controls.
 * @param {Element|null|undefined} container
 * @param {string} html
 * @returns {boolean} true when the DOM was replaced
 */
export function setHtmlIfChanged(container, html) {
  if (!container) return false;
  const next = String(html ?? '');
  if (lastSlotHtml.get(container) === next) return false;
  container.innerHTML = next;
  lastSlotHtml.set(container, next);
  return true;
}

/**
 * @param {Element|null|undefined} node
 * @param {string} className
 * @param {boolean} on
 */
export function toggleClass(node, className, on) {
  if (!node?.classList) return;
  if (on) node.classList.add(className);
  else node.classList.remove(className);
}

/**
 * @param {Element|null|undefined} node
 * @param {string} name
 * @param {string|null|undefined} value
 */
export function setAttr(node, name, value) {
  if (!node?.setAttribute) return;
  if (value == null) {
    node.removeAttribute?.(name);
    return;
  }
  node.setAttribute(name, String(value));
}
