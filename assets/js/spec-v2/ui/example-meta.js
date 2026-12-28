/**
 * Short display names + 3-word category tags for the Example App picker.
 */

import { UNIFIED_TEMPLATE_META } from './handoff-map.js?v=20261228a';

/** @type {Record<string, { shortTitle: string, categoryTag: string }>} */
export const EXAMPLE_DISPLAY_META = Object.freeze({
  'saas-crm': { shortTitle: 'Pipeflow CRM', categoryTag: 'Sales Pipeline' },
  'habit-tracker-mobile': { shortTitle: 'Streakly', categoryTag: 'Habit Tracker' },
  'ai-support-agent': { shortTitle: 'Aether Assist', categoryTag: 'AI Support' },
  'saas-mvp': { shortTitle: 'LaunchPad', categoryTag: 'SaaS MVP' },
  'mobile-app': { shortTitle: 'Habitide', categoryTag: 'Habit Tracker' },
  'ai-agent-tool': { shortTitle: 'ReviewerMCP', categoryTag: 'Code Review' },
  loyalcart: { shortTitle: 'LoyalCart', categoryTag: 'E-Commerce Loyalty' },
  glowdesk: { shortTitle: 'GlowDesk', categoryTag: 'Clinic Booking' },
  mathtrack: { shortTitle: 'MathTrack', categoryTag: 'Online Academy' },
  clientsprint: { shortTitle: 'ClientSprint', categoryTag: 'Agency Portal' }
});

/**
 * @param {string} id
 * @param {string} [fallbackTitle]
 */
export function exampleShortTitle(id, fallbackTitle = '') {
  const meta = EXAMPLE_DISPLAY_META[id];
  if (meta?.shortTitle) return meta.shortTitle;
  const fromUnified = UNIFIED_TEMPLATE_META.find((m) => m.id === id);
  const raw = fallbackTitle || fromUnified?.title || id;
  return String(raw).split(/[—–-]/)[0].trim() || id;
}

/**
 * @param {string} id
 */
export function exampleCategoryTag(id) {
  return EXAMPLE_DISPLAY_META[id]?.categoryTag || 'App Spec';
}

/**
 * Menu row label: `Habitide · Habit Tracker`
 * @param {string} id
 * @param {string} [fallbackTitle]
 */
export function exampleMenuLabel(id, fallbackTitle = '') {
  return `${exampleShortTitle(id, fallbackTitle)} · ${exampleCategoryTag(id)}`;
}
