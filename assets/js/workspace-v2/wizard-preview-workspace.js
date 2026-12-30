/**
 * Load unsigned wizard Spec preview into Workspace without hitting the API.
 * Source of truth: sessionStorage `specifys_wizard_preview_spec`.
 */

import { adaptSpecExampleToWorkspace } from './spec-example-to-workspace.js?v=20261228c';
import { buildAgentsMd } from './agent-pack.js?v=20261228c';

export const WIZARD_PREVIEW_STORAGE_KEY = 'specifys_wizard_preview_spec';

/**
 * Short-lived cross-tab handoff. Needed because Export → Brief opens
 * `target=_blank` with `rel=noopener`, which does NOT inherit sessionStorage.
 * Spec content never goes in the URL.
 */
export const WIZARD_PREVIEW_HANDOFF_KEY = 'specifys_wizard_preview_handoff';

/** Handoff expires quickly so leftover localStorage cannot revive stale specs. */
export const WIZARD_PREVIEW_HANDOFF_TTL_MS = 60_000;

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
 * Stage the current in-memory Spec for a new tab (Brief) opened with noopener.
 * @param {Storage|null|undefined} localStore
 * @param {object} spec
 * @param {{ now?: number }} [opts]
 * @returns {boolean}
 */
export function stageWizardPreviewHandoff(localStore, spec, opts = {}) {
  if (!localStore?.setItem || !spec || typeof spec !== 'object') return false;
  try {
    const payload = {
      stagedAt: typeof opts.now === 'number' ? opts.now : Date.now(),
      spec: {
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
      }
    };
    localStore.setItem(WIZARD_PREVIEW_HANDOFF_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Consume a fresh handoff into this tab's sessionStorage, then delete it.
 * Refresh of the Brief tab keeps working via sessionStorage after consume.
 * @param {Storage|null|undefined} localStore
 * @param {Storage|null|undefined} sessionStore
 * @param {{ now?: number, ttlMs?: number }} [opts]
 * @returns {object|null}
 */
export function consumeWizardPreviewHandoff(localStore, sessionStore, opts = {}) {
  if (!localStore?.getItem) return null;
  const ttl =
    typeof opts.ttlMs === 'number' ? opts.ttlMs : WIZARD_PREVIEW_HANDOFF_TTL_MS;
  const now = typeof opts.now === 'number' ? opts.now : Date.now();
  try {
    const raw = localStore.getItem(WIZARD_PREVIEW_HANDOFF_KEY);
    if (!raw) return null;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      try {
        localStore.removeItem?.(WIZARD_PREVIEW_HANDOFF_KEY);
      } catch {
        /* ignore */
      }
      return null;
    }
    const stagedAt = Number(parsed?.stagedAt || 0);
    const spec = parsed?.spec;
    const fresh = stagedAt > 0 && now - stagedAt <= ttl;
    try {
      localStore.removeItem?.(WIZARD_PREVIEW_HANDOFF_KEY);
    } catch {
      /* ignore */
    }
    if (!fresh || !spec || typeof spec !== 'object') return null;
    writeWizardPreviewSpec(sessionStore, spec);
    return spec;
  } catch {
    return null;
  }
}

/**
 * Resolve wizard preview for a page that may have been opened in a new tab.
 * Prefers this tab's sessionStorage; falls back to consuming a short-lived handoff.
 * @param {Storage|null|undefined} sessionStore
 * @param {Storage|null|undefined} localStore
 * @param {{ now?: number, ttlMs?: number }} [opts]
 * @returns {object|null}
 */
export function resolveWizardPreviewForTab(sessionStore, localStore, opts = {}) {
  const fromSession = readWizardPreviewSpec(sessionStore);
  if (fromSession) return fromSession;
  return consumeWizardPreviewHandoff(localStore, sessionStore, opts);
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
