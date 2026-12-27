/**
 * Spec 2.0 ↔ Workspace v2 bidirectional handoff.
 * Preserves the exact project/template id in both directions.
 */

export const DEFAULT_WORKSPACE_TEMPLATE_ID = 'saas-mvp';
export const DEFAULT_WORKSPACE_SPEC_ID = 'template-saas-mvp';
export const DEFAULT_SPEC_EXAMPLE_ID = 'saas-crm';

/** Spec 2.0 catalog example ids (core + Sprint 10 gallery). */
export const SPEC_EXAMPLE_IDS = Object.freeze([
  'saas-crm',
  'habit-tracker-mobile',
  'habit-tracker',
  'ai-support-agent',
  'ai-code-reviewer',
  'loyalcart',
  'glowdesk',
  'mathtrack',
  'clientsprint'
]);

/** Workspace v2 starter template ids (3). */
export const WORKSPACE_TEMPLATE_IDS = Object.freeze([
  'saas-mvp',
  'mobile-app',
  'ai-agent-tool'
]);

/** First-class template keys (homepage six + Sprint 10 gallery). */
export const UNIFIED_TEMPLATE_IDS = Object.freeze([
  'saas-crm',
  'habit-tracker-mobile',
  'ai-support-agent',
  'saas-mvp',
  'mobile-app',
  'ai-agent-tool',
  'loyalcart',
  'glowdesk',
  'mathtrack',
  'clientsprint'
]);

/**
 * Optional related-starter hints — never used to replace content identity.
 * Spec example → related workspace starter (for "related" UX only).
 */
export const RELATED_TEMPLATE_HINT = Object.freeze({
  'saas-crm': 'saas-mvp',
  'habit-tracker-mobile': 'mobile-app',
  'habit-tracker': 'mobile-app',
  'ai-support-agent': 'ai-agent-tool',
  'ai-code-reviewer': 'ai-agent-tool'
});

/** Alias → canonical project id (preserve identity, normalize aliases only). */
export const ID_ALIASES = Object.freeze({
  'habit-tracker': 'habit-tracker-mobile',
  'ai-code-reviewer': 'ai-support-agent',
  launchpad: 'saas-mvp',
  LaunchPad: 'saas-mvp',
  'template-saas-mvp': 'saas-mvp',
  'template-mobile-app': 'mobile-app',
  'template-ai-agent-tool': 'ai-agent-tool'
});

/**
 * Backward-compatible map kept for callers that still import SPEC_TO_TEMPLATE.
 * Values are identity-preserving (same id family), not Pipeflow→LaunchPad swaps.
 */
export const SPEC_TO_TEMPLATE = Object.freeze({
  'saas-crm': 'saas-crm',
  'habit-tracker-mobile': 'habit-tracker-mobile',
  'habit-tracker': 'habit-tracker-mobile',
  'ai-support-agent': 'ai-support-agent',
  'ai-code-reviewer': 'ai-support-agent',
  'saas-mvp': 'saas-mvp',
  'mobile-app': 'mobile-app',
  'ai-agent-tool': 'ai-agent-tool',
  'template-saas-mvp': 'saas-mvp',
  'template-mobile-app': 'mobile-app',
  'template-ai-agent-tool': 'ai-agent-tool',
  launchpad: 'saas-mvp',
  LaunchPad: 'saas-mvp',
  loyalcart: 'loyalcart',
  glowdesk: 'glowdesk',
  mathtrack: 'mathtrack',
  clientsprint: 'clientsprint'
});

/**
 * @param {string|null|undefined} id
 * @returns {string|null}
 */
export function canonicalizeProjectId(id) {
  if (!id) return null;
  const raw = String(id);
  if (ID_ALIASES[raw]) return ID_ALIASES[raw];
  if (raw.startsWith('template-')) {
    const stripped = raw.slice('template-'.length);
    if (WORKSPACE_TEMPLATE_IDS.includes(stripped)) return stripped;
  }
  return raw;
}

/**
 * @param {string|null|undefined} specId
 * @returns {boolean}
 */
export function isKnownSpecExample(specId) {
  if (!specId) return false;
  const id = canonicalizeProjectId(specId);
  return SPEC_EXAMPLE_IDS.includes(id) || SPEC_EXAMPLE_IDS.includes(String(specId));
}

/**
 * @param {string|null|undefined} id
 * @returns {boolean}
 */
export function isWorkspaceTemplateId(id) {
  if (!id) return false;
  const canonical = canonicalizeProjectId(id);
  return WORKSPACE_TEMPLATE_IDS.includes(canonical);
}

/**
 * @param {string|null|undefined} id
 * @returns {boolean}
 */
export function isUnifiedTemplateId(id) {
  if (!id) return false;
  const canonical = canonicalizeProjectId(id);
  return UNIFIED_TEMPLATE_IDS.includes(canonical);
}

/**
 * Resolve the project id to load in Workspace — preserve Spec example ids.
 * @param {string|null|undefined} specId
 * @returns {string|null}
 */
export function templateIdForSpec(specId) {
  if (!specId) return DEFAULT_WORKSPACE_TEMPLATE_ID;
  const canonical = canonicalizeProjectId(specId);
  if (isUnifiedTemplateId(canonical)) return canonical;
  return SPEC_TO_TEMPLATE[String(specId)] || null;
}

/**
 * Prefer a stable workspace id that matches the open Spec/project.
 * @param {string|null|undefined} specId
 * @returns {string}
 */
export function resolveWorkspaceBootId(specId) {
  if (!specId) return DEFAULT_WORKSPACE_SPEC_ID;
  const canonical = canonicalizeProjectId(specId);
  if (isWorkspaceTemplateId(canonical)) return `template-${canonical}`;
  if (isKnownSpecExample(canonical) || isUnifiedTemplateId(canonical)) return canonical;
  return String(specId);
}

/**
 * Related starter hint only — never use for content replacement.
 * @param {string|null|undefined} specId
 */
export function relatedTemplateHint(specId) {
  const canonical = canonicalizeProjectId(specId);
  return RELATED_TEMPLATE_HINT[canonical] || RELATED_TEMPLATE_HINT[String(specId)] || null;
}

/**
 * Display metadata for the unified 6-template picker.
 */
export const UNIFIED_TEMPLATE_META = Object.freeze([
  { id: 'saas-crm', title: 'Pipeflow CRM', kind: 'spec-example' },
  { id: 'habit-tracker-mobile', title: 'Streakly', kind: 'spec-example' },
  { id: 'ai-support-agent', title: 'Aether Assist', kind: 'spec-example' },
  { id: 'saas-mvp', title: 'LaunchPad — B2B SaaS MVP', kind: 'workspace-template' },
  { id: 'mobile-app', title: 'Habitide — Habit & Health Companion', kind: 'workspace-template' },
  { id: 'ai-agent-tool', title: 'ReviewerMCP — AI Code-Review & MCP Agent Tool', kind: 'workspace-template' },
  { id: 'loyalcart', title: 'LoyalCart · E-Commerce Loyalty & Referrals', kind: 'spec-example' },
  { id: 'glowdesk', title: 'GlowDesk · Clinic & Salon Booking CRM', kind: 'spec-example' },
  { id: 'mathtrack', title: 'MathTrack · Online Academy & Parent Portal', kind: 'spec-example' },
  { id: 'clientsprint', title: 'ClientSprint · Agency Discovery & Sign-Off Portal', kind: 'spec-example' }
]);
