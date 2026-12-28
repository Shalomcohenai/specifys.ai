/**
 * Accessible toolbar dropdown menus (Tools / Export) for Spec 2.0 + Workspace.
 * Menu items keep existing data-action / data-testid hooks so handlers stay intact.
 */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Compact inline icons for menu rows (24×24 viewBox, currentColor). */
export const TOOLBAR_ICONS = Object.freeze({
  spark:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3l1.6 4.9L18.5 9.5l-4.9 1.6L12 16l-1.6-4.9L5.5 9.5l4.9-1.6L12 3zm6.5 9.5l.9 2.7 2.7.9-2.7.9-.9 2.7-.9-2.7-2.7-.9 2.7-.9.9-2.7zM5.5 14l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.1z"/></svg>',
  refresh:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M17.65 6.35A7.95 7.95 0 0012 4V1L7 6l5 5V7c2.76 0 5 2.24 5 5a5 5 0 01-8.66 3.54l-1.42 1.42A7 7 0 1019 12c0-1.93-.78-3.68-2.05-4.95z"/></svg>',
  megaphone:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 8H4a2 2 0 00-2 2v4a2 2 0 002 2h1v3l3.5-3H12l6 3V5l-6 3zm8.5 2a2.5 2.5 0 010 5v-5z"/></svg>',
  grid:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 3h8v8H3V3zm10 0h8v8h-8V3zM3 13h8v8H3v-8zm10 0h8v8h-8v-8z"/></svg>',
  scan:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4 4h6v2H6v4H4V4zm10 0h6v6h-2V6h-4V4zM4 14h2v4h4v2H4v-6zm14 0h2v6h-6v-2h4v-4zM8 11h8v2H8v-2z"/></svg>',
  compile:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8.5 7.5L4 12l4.5 4.5 1.4-1.4L6.8 12l3.1-3.1L8.5 7.5zm7 0l-1.4 1.4L17.2 12l-3.1 3.1 1.4 1.4L20 12l-4.5-4.5z"/></svg>',
  matrix:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 5h18v2H3V5zm0 6h18v2H3v-2zm0 6h12v2H3v-2z"/></svg>',
  inbox:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M19 3H5a2 2 0 00-2 2v14l4-4h12a2 2 0 002-2V5a2 2 0 00-2-2z"/></svg>',
  view:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 5C7 5 2.7 8.1 1 12c1.7 3.9 6 7 11 7s9.3-3.1 11-7c-1.7-3.9-6-7-11-7zm0 12a5 5 0 110-10 5 5 0 010 10zm0-8a3 3 0 100 6 3 3 0 000-6z"/></svg>',
  export:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M5 20h14v-2H5v2zM12 2l-5 5h3v6h4V7h3l-5-5z"/></svg>',
  share:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M18 16.1a3 3 0 00-2.1.9l-7.1-4.1a3.1 3.1 0 000-1.8l7.1-4.1A3 3 0 1015 5a3 3 0 00.1.7L8 9.8a3 3 0 100 4.4l7.1 4.1A3 3 0 1018 16.1z"/></svg>',
  copy:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M16 1H4a2 2 0 00-2 2v12h2V3h12V1zm3 4H8a2 2 0 00-2 2v14a2 2 0 002 2h11a2 2 0 002-2V7a2 2 0 00-2-2zm0 16H8V7h11v14z"/></svg>',
  mcp:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7 7h4v4H7V7zm6 0h4v4h-4V7zM7 13h4v4H7v-4zm6 0h4v4h-4v-4zM4 4v16h16V4H4zm14 14H6V6h12v12z"/></svg>',
  brief:
    '<svg class="tb-menu__icon-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zm1 7V3.5L18.5 9H15zM8 13h8v2H8v-2zm0 4h5v2H8v-2z"/></svg>'
});

/**
 * @typedef {{
 *   title: string,
 *   subtitle: string,
 *   icon?: string,
 *   tag?: 'button' | 'a',
 *   href?: string,
 *   attrs?: Record<string, string | boolean | null | undefined>,
 *   testId?: string
 * }} ToolbarMenuItem
 */

/**
 * @param {{
 *   id: string,
 *   label: string,
 *   testId?: string,
 *   items: ToolbarMenuItem[],
 *   btnClass?: string,
 *   align?: 'left' | 'right',
 *   callout?: {
 *     text: string,
 *     href?: string,
 *     cta?: string,
 *     testId?: string,
 *     ctaTestId?: string,
 *     surface?: string
 *   } | null
 * }} opts
 * @returns {string}
 */
export function toolbarMenuHtml(opts) {
  const id = opts.id || 'tb-menu';
  const label = opts.label || 'Menu';
  const testId = opts.testId || `${id}-toggle`;
  const btnClass = opts.btnClass || 's2-btn s2-btn-ghost ws-btn ws-btn--ghost';
  const align = opts.align === 'left' ? 'is-align-left' : 'is-align-right';
  const panelId = `${id}-panel`;
  const items = Array.isArray(opts.items) ? opts.items : [];

  const rows = items
    .map((item, index) => {
      const tag = item.tag === 'a' ? 'a' : 'button';
      const icon = item.icon || TOOLBAR_ICONS.spark;
      const attrs = { ...(item.attrs || {}) };
      if (item.testId && !attrs['data-testid']) attrs['data-testid'] = item.testId;
      const attrStr = Object.entries(attrs)
        .filter(([, v]) => v !== null && v !== undefined && v !== false)
        .map(([k, v]) => (v === true ? k : `${k}="${escapeHtml(String(v))}"`))
        .join(' ');
      const hrefAttr = tag === 'a' && item.href ? ` href="${escapeHtml(item.href)}"` : '';
      const typeAttr = tag === 'button' ? ' type="button"' : '';
      return `
        <${tag}${typeAttr}${hrefAttr}
          class="tb-menu__item"
          role="menuitem"
          tabindex="-1"
          data-tb-menu-item
          data-tb-menu-index="${index}"
          ${attrStr}
        >
          <span class="tb-menu__icon" aria-hidden="true">${icon}</span>
          <span class="tb-menu__text">
            <span class="tb-menu__title">${escapeHtml(item.title)}</span>
            <span class="tb-menu__subtitle">${escapeHtml(item.subtitle)}</span>
          </span>
        </${tag}>`;
    })
    .join('');

  const callout = opts.callout && typeof opts.callout === 'object' ? opts.callout : null;
  const calloutHtml = callout
    ? `
      <div class="tb-menu__callout" data-testid="${escapeHtml(callout.testId || `${id}-pro-callout`)}" role="note">
        <p class="tb-menu__callout-text">${escapeHtml(callout.text || '')}</p>
        ${
          callout.href
            ? `<a class="tb-menu__callout-cta" href="${escapeHtml(callout.href)}" data-testid="${escapeHtml(
                callout.ctaTestId || `${id}-pro-cta`
              )}" data-pro-cta="1" data-pro-surface="${escapeHtml(callout.surface || id)}">${escapeHtml(
                callout.cta || 'Upgrade to Pro'
              )}</a>`
            : ''
        }
      </div>`
    : '';

  return `
    <div class="tb-menu ${align}" data-tb-menu data-testid="${escapeHtml(id)}" data-tb-menu-id="${escapeHtml(id)}">
      <button
        type="button"
        class="tb-menu__toggle ${btnClass}"
        data-tb-menu-toggle
        data-testid="${escapeHtml(testId)}"
        aria-haspopup="menu"
        aria-expanded="false"
        aria-controls="${escapeHtml(panelId)}"
        id="${escapeHtml(id)}-toggle"
      >
        <span class="tb-menu__toggle-label">${escapeHtml(label)}</span>
        <span class="tb-menu__caret" aria-hidden="true">▾</span>
      </button>
      <div
        class="tb-menu__panel"
        id="${escapeHtml(panelId)}"
        role="menu"
        aria-labelledby="${escapeHtml(id)}-toggle"
        hidden
        data-tb-menu-panel
        data-testid="${escapeHtml(id)}-panel"
      >
        ${rows}
        ${calloutHtml}
      </div>
    </div>`;
}

/**
 * Compact template/example picker as a labeled dropdown (replaces pill strips).
 * @param {{
 *   id: string,
 *   label: string,
 *   activeLabel: string,
 *   testId?: string,
 *   items: Array<{ id: string, title: string, subtitle?: string, active?: boolean, attrs?: Record<string, string> }>,
 *   btnClass?: string
 * }} opts
 */
export function templatePickerHtml(opts) {
  const id = opts.id || 'template-picker';
  const label = opts.label || 'Template';
  const activeLabel = opts.activeLabel || 'Select…';
  const testId = opts.testId || id;
  const btnClass = opts.btnClass || 's2-btn s2-btn-ghost ws-btn ws-btn--ghost';
  const items = Array.isArray(opts.items) ? opts.items : [];

  const rows = items
    .map((item, index) => {
      const attrs = { ...(item.attrs || {}) };
      const attrStr = Object.entries(attrs)
        .filter(([, v]) => v !== null && v !== undefined && v !== false)
        .map(([k, v]) => (v === true ? k : `${k}="${escapeHtml(String(v))}"`))
        .join(' ');
      const activeClass = item.active ? ' is-active' : '';
      const subtitle = item.subtitle
        ? `<span class="tb-menu__subtitle">${escapeHtml(item.subtitle)}</span>`
        : '';
      return `
        <button
          type="button"
          class="tb-menu__item tb-menu__item--compact${activeClass}"
          role="menuitem"
          tabindex="-1"
          data-tb-menu-item
          data-tb-menu-index="${index}"
          ${attrStr}
        >
          <span class="tb-menu__text">
            <span class="tb-menu__title">${escapeHtml(item.title)}</span>
            ${subtitle}
          </span>
        </button>`;
    })
    .join('');

  return `
    <div class="tb-menu tb-menu--templates is-align-left" data-tb-menu data-testid="${escapeHtml(testId)}" data-tb-menu-id="${escapeHtml(id)}">
      <button
        type="button"
        class="tb-menu__toggle ${btnClass}"
        data-tb-menu-toggle
        data-testid="${escapeHtml(testId)}-toggle"
        aria-haspopup="menu"
        aria-expanded="false"
        aria-controls="${escapeHtml(id)}-panel"
        id="${escapeHtml(id)}-toggle"
      >
        <span class="tb-menu__toggle-prefix">${escapeHtml(label)}</span>
        <span class="tb-menu__toggle-label">${escapeHtml(activeLabel)}</span>
        <span class="tb-menu__caret" aria-hidden="true">▾</span>
      </button>
      <div
        class="tb-menu__panel"
        id="${escapeHtml(id)}-panel"
        role="menu"
        aria-labelledby="${escapeHtml(id)}-toggle"
        hidden
        data-tb-menu-panel
        data-testid="${escapeHtml(testId)}-panel"
      >
        ${rows}
      </div>
    </div>`;
}

/**
 * Bind open/close/keyboard for all [data-tb-menu] roots under `root`.
 * Safe to call after each re-render (idempotent via data-tb-bound).
 * @param {ParentNode} root
 * @returns {{ closeAll: () => void, destroy: () => void }}
 */
export function bindToolbarMenus(root) {
  if (!root || typeof root.querySelectorAll !== 'function') {
    return { closeAll() {}, destroy() {} };
  }

  const doc = root.ownerDocument || globalThis.document;
  if (!doc || typeof doc.addEventListener !== 'function') {
    return { closeAll() {}, destroy() {} };
  }

  function closeMenu(menu) {
    if (!menu) return;
    const toggle = menu.querySelector('[data-tb-menu-toggle]');
    const panel = menu.querySelector('[data-tb-menu-panel]');
    menu.classList.remove('is-open');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    if (panel) {
      panel.hidden = true;
      resetPanelStyle(panel);
    }
  }

  function closeAll(except = null) {
    root.querySelectorAll('[data-tb-menu].is-open').forEach((menu) => {
      if (menu !== except) closeMenu(menu);
    });
  }

  function placePanel(menu, toggle, panel) {
    const pad = 8;
    const toggleRect = toggle.getBoundingClientRect();
    const vw = window.innerWidth || 1024;
    const preferRight = menu.classList.contains('is-align-right');

    // Fixed positioning keeps menus inside the viewport on mobile and desktop.
    panel.style.position = 'fixed';
    panel.style.top = `${Math.round(toggleRect.bottom + 6)}px`;
    panel.style.bottom = 'auto';
    panel.style.maxWidth = `${Math.min(360, vw - pad * 2)}px`;
    panel.style.minWidth = `${Math.min(280, vw - pad * 2)}px`;
    panel.style.width = 'max-content';

    // Measure after applying width constraints
    const width = Math.min(panel.getBoundingClientRect().width || 320, vw - pad * 2);
    let left;
    if (preferRight) {
      left = Math.round(toggleRect.right - width);
    } else {
      left = Math.round(toggleRect.left);
    }
    left = Math.max(pad, Math.min(left, vw - width - pad));
    panel.style.left = `${left}px`;
    panel.style.right = 'auto';
  }

  function openMenu(menu) {
    closeAll(menu);
    const toggle = menu.querySelector('[data-tb-menu-toggle]');
    const panel = menu.querySelector('[data-tb-menu-panel]');
    menu.classList.add('is-open');
    if (toggle) toggle.setAttribute('aria-expanded', 'true');
    if (panel) {
      panel.hidden = false;
      requestAnimationFrame(() => placePanel(menu, toggle, panel));
    }
  }

  function resetPanelStyle(panel) {
    if (!panel) return;
    panel.style.position = '';
    panel.style.top = '';
    panel.style.bottom = '';
    panel.style.left = '';
    panel.style.right = '';
    panel.style.width = '';
    panel.style.minWidth = '';
    panel.style.maxWidth = '';
  }

  function toggleMenu(menu) {
    if (menu.classList.contains('is-open')) closeMenu(menu);
    else openMenu(menu);
  }

  function onRootClick(event) {
    const toggle = event.target?.closest?.('[data-tb-menu-toggle]');
    if (toggle && root.contains(toggle)) {
      const menu = toggle.closest('[data-tb-menu]');
      if (menu) {
        event.preventDefault();
        event.stopPropagation();
        toggleMenu(menu);
      }
      return;
    }

    const item = event.target?.closest?.('[data-tb-menu-item]');
    if (item && root.contains(item)) {
      const menu = item.closest('[data-tb-menu]');
      // Close after activating; let the existing action handler run via bubble.
      closeMenu(menu);
      return;
    }

    // Outside click within root closes menus; document listener covers outside root.
    if (!event.target?.closest?.('[data-tb-menu]')) {
      closeAll();
    }
  }

  function onDocClick(event) {
    if (!root.contains(event.target) || !event.target?.closest?.('[data-tb-menu]')) {
      // If click is outside any open menu under root, close.
      const open = root.querySelector('[data-tb-menu].is-open');
      if (open && !open.contains(event.target)) closeAll();
    }
  }

  function onKeydown(event) {
    if (event.key === 'Escape') {
      const open = root.querySelector('[data-tb-menu].is-open');
      if (open) {
        event.preventDefault();
        event.stopPropagation();
        const toggle = open.querySelector('[data-tb-menu-toggle]');
        closeMenu(open);
        toggle?.focus?.();
      }
      return;
    }

    const open = root.querySelector('[data-tb-menu].is-open');
    if (!open) return;
    const panel = open.querySelector('[data-tb-menu-panel]');
    const items = Array.from(panel?.querySelectorAll('[data-tb-menu-item]') || []);
    if (!items.length) return;

    const active = doc.activeElement;
    const idx = items.indexOf(active);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = items[(idx + 1 + items.length) % items.length];
      next?.focus?.();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = items[(idx - 1 + items.length) % items.length];
      prev?.focus?.();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus?.();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus?.();
    }
  }

  // Avoid double-binding if paint() re-runs without remounting the root.
  if (root.__tbMenuBound) {
    root.__tbMenuBound.destroy();
  }

  root.addEventListener('click', onRootClick, true);
  doc.addEventListener('click', onDocClick, true);
  doc.addEventListener('keydown', onKeydown, true);

  const api = {
    closeAll,
    destroy() {
      root.removeEventListener('click', onRootClick, true);
      doc.removeEventListener('click', onDocClick, true);
      doc.removeEventListener('keydown', onKeydown, true);
      if (root.__tbMenuBound === api) root.__tbMenuBound = null;
    }
  };
  root.__tbMenuBound = api;
  return api;
}
