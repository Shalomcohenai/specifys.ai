/**
 * Compact 16×16 stroke icons for Spec Viewer navigation tabs.
 * Icons are aria-hidden; accessible names come from the tab label text.
 */

const ATTRS =
  'class="s2-tab-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';

export const TAB_ICONS = Object.freeze({
  overview: `<svg ${ATTRS}><circle cx="12" cy="12" r="3"/><path d="M12 2v2.5M12 19.5V22M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M2 12h2.5M19.5 12H22M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77"/><path d="M8 16h8"/></svg>`,
  screens: `<svg ${ATTRS}><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M9 18h6"/><path d="M8 6h8M8 9h8M8 12h5"/></svg>`,
  system: `<svg ${ATTRS}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/><circle cx="18" cy="6" r="1.5" fill="currentColor" stroke="none"/></svg>`,
  tasks: `<svg ${ATTRS}><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/><path d="M3.5 6.5l1 1 2-2"/></svg>`,
  gtm: `<svg ${ATTRS}><path d="M4 19l7-7 3 3 6-7"/><path d="M15 8h5v5"/><path d="M4 12v7h7"/></svg>`,
  ask: `<svg ${ATTRS}><path d="M12 3l1.2 3.6L17 8l-3.8 1.4L12 13l-1.2-3.6L7 8l3.8-1.4L12 3z"/><path d="M5 16l.8 2.2L8 19l-2.2.8L5 22l-.8-2.2L2 19l2.2-.8L5 16z"/><path d="M18 14l.6 1.6L20 16l-1.4.5L18 18l-.6-1.5L16 16l1.4-.4L18 14z"/></svg>`
});

/**
 * @param {string} iconKey
 * @returns {string}
 */
export function tabIconHtml(iconKey) {
  return TAB_ICONS[iconKey] || TAB_ICONS.overview;
}
