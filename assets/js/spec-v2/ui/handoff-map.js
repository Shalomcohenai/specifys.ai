/**
 * Spec 2.0 example ↔ Workspace v2 template handoff mapping.
 * Keeps demo navigation on clean templates — never RelayDesk.
 */

export const DEFAULT_WORKSPACE_TEMPLATE_ID = 'saas-mvp';
export const DEFAULT_WORKSPACE_SPEC_ID = 'template-saas-mvp';

/** Known Spec 2.0 catalog example ids. */
export const SPEC_EXAMPLE_IDS = Object.freeze([
  'saas-crm',
  'habit-tracker-mobile',
  'habit-tracker',
  'ai-support-agent',
  'ai-code-reviewer'
]);

/** Spec example id → Workspace template id */
export const SPEC_TO_TEMPLATE = Object.freeze({
  'saas-crm': 'saas-mvp',
  'habit-tracker-mobile': 'mobile-app',
  'habit-tracker': 'mobile-app',
  'ai-support-agent': 'ai-agent-tool',
  'ai-code-reviewer': 'ai-agent-tool',
  'saas-mvp': 'saas-mvp',
  'mobile-app': 'mobile-app',
  'ai-agent-tool': 'ai-agent-tool',
  'template-saas-mvp': 'saas-mvp',
  'template-mobile-app': 'mobile-app',
  'template-ai-agent-tool': 'ai-agent-tool',
  launchpad: 'saas-mvp',
  LaunchPad: 'saas-mvp'
});

/**
 * @param {string|null|undefined} specId
 * @returns {boolean}
 */
export function isKnownSpecExample(specId) {
  if (!specId) return false;
  const id = String(specId);
  return SPEC_EXAMPLE_IDS.includes(id) || Boolean(SPEC_TO_TEMPLATE[id]);
}

/**
 * Resolve a Workspace template id for a Spec 2.0 / URL id.
 * @param {string|null|undefined} specId
 * @returns {string|null}
 */
export function templateIdForSpec(specId) {
  if (!specId) return DEFAULT_WORKSPACE_TEMPLATE_ID;
  return SPEC_TO_TEMPLATE[String(specId)] || null;
}

/**
 * Prefer a stable workspace id that matches the open Spec example.
 * @param {string|null|undefined} specId
 * @returns {string}
 */
export function resolveWorkspaceBootId(specId) {
  if (!specId) return DEFAULT_WORKSPACE_SPEC_ID;
  const id = String(specId);
  if (id.startsWith('template-')) return id;
  const templateId = templateIdForSpec(id);
  if (templateId && isKnownSpecExample(id)) return id;
  if (templateId) return `template-${templateId}`;
  return id;
}
