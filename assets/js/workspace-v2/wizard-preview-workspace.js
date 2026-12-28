/**
 * Load unsigned wizard Spec preview into Workspace without hitting the API.
 * Source of truth: sessionStorage `specifys_wizard_preview_spec`.
 */

import { adaptSpecExampleToWorkspace } from './spec-example-to-workspace.js?v=20261228a';
import { buildAgentsMd } from './agent-pack.js?v=20261228a';

export const WIZARD_PREVIEW_STORAGE_KEY = 'specifys_wizard_preview_spec';

/**
 * @param {Storage|null|undefined} storage
 * @returns {object|null}
 */
export function readWizardPreviewSpec(storage) {
  try {
    const raw = storage?.getItem?.(WIZARD_PREVIEW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Persist Spec Viewer Quick-Add mutations so Workspace `?preview=wizard` sees them.
 * @param {Storage|null|undefined} storage
 * @param {object} spec
 * @returns {boolean}
 */
export function writeWizardPreviewSpec(storage, spec) {
  if (!storage?.setItem || !spec || typeof spec !== 'object') return false;
  try {
    const payload = {
      ...spec,
      preview: true,
      persisted: false,
      meta: {
        ...(spec.meta || {}),
        wizardPreview: true,
        previewNotice:
          spec.meta?.previewNotice ||
          'Sign in free to save this spec permanently to your account'
      }
    };
    storage.setItem(WIZARD_PREVIEW_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Adapt a Spec 2.0 preview document into Workspace living-board shape.
 * @param {object} previewSpec
 * @returns {object}
 */
export function adaptWizardPreviewToWorkspace(previewSpec) {
  if (!previewSpec || typeof previewSpec !== 'object') {
    throw new Error('Wizard preview Spec is missing');
  }

  const title =
    String(previewSpec.title || previewSpec.name || previewSpec.brief?.appName || '').trim() ||
    'Untitled Preview Spec';

  const exampleLike = {
    id: previewSpec.id || 'wizard-preview',
    title,
    brief: previewSpec.brief || previewSpec.overview || {},
    requirements: Array.isArray(previewSpec.requirements) ? previewSpec.requirements : [],
    tasks: Array.isArray(previewSpec.tasks) ? previewSpec.tasks : [],
    architecture: previewSpec.architecture || { nodes: [], edges: [], dataModels: [], components: [] },
    dataModels: previewSpec.dataModels || previewSpec.architecture?.dataModels || [],
    apiContract: previewSpec.apiContract || {
      endpoints: Array.isArray(previewSpec.apis) ? previewSpec.apis : []
    },
    apis: previewSpec.apis || []
  };

  const workspace = adaptSpecExampleToWorkspace(exampleLike, {
    specId: 'wizard-preview'
  });

  workspace.title = title;
  workspace.mode = 'preview';
  // Carry Spec Viewer Quick-Add mutations (screens + integrations) into Workspace preview.
  workspace.screens = Array.isArray(previewSpec.screens) ? previewSpec.screens.slice() : [];
  workspace.integrations = Array.isArray(previewSpec.integrations)
    ? previewSpec.integrations.slice()
    : [];

  // Quick-Add may append integrations only to architecture.nodes while components
  // already exist — merge missing external services so Architecture + AGENTS.md stay in sync.
  if (workspace.integrations.length) {
    const components = Array.isArray(workspace.architecture?.components)
      ? workspace.architecture.components.slice()
      : [];
    const existing = new Set(
      components.map((c) => String(c?.name || c?.label || '').trim().toLowerCase()).filter(Boolean)
    );
    for (const item of workspace.integrations) {
      const name = String(item?.name || item?.label || '').trim();
      if (!name || existing.has(name.toLowerCase())) continue;
      existing.add(name.toLowerCase());
      components.push({
        id: item.id || `int-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name,
        role: String(item.purpose || item.description || 'External integration').trim(),
        layer: 'external'
      });
    }
    workspace.architecture = {
      ...(workspace.architecture || {}),
      components
    };
  }

  workspace.meta = {
    ...(workspace.meta || {}),
    wizardPreview: true,
    preview: true,
    catalogKind: 'wizard-preview',
    controlPlaneReady: true
  };

  try {
    workspace.cursorRulesPreview = buildAgentsMd(workspace);
  } catch {
    workspace.cursorRulesPreview = `# AGENTS.md — ${title}\n\nImplement against this Specifys wizard preview Spec.\n`;
  }

  return workspace;
}

/**
 * @param {Storage|null|undefined} storage
 * @returns {{ workspace: object, previewSpec: object }|null}
 */
export function loadWizardPreviewWorkspace(storage) {
  const previewSpec = readWizardPreviewSpec(storage);
  if (!previewSpec) return null;
  return {
    previewSpec,
    workspace: adaptWizardPreviewToWorkspace(previewSpec)
  };
}
