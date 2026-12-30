/**
 * Spec 2.0 Examples Loader & cross-link integrity validator.
 *
 * Compatible with:
 * - Vite ESM browser builds
 * - Node unit tests (`node --test`, JSON import attributes)
 * - Classic consumers via `globalThis.SpecifysSpecV2Examples`
 *
 * Isolation: reads only assets/data/spec-v2-examples.json — no legacy workspace-v2 deps.
 */

import examplesCatalog from '../../../data/spec-v2-examples.json?v=20261230m' with { type: 'json' };
import { listSprint10GalleryExamples } from '../ui/sprint10-gallery-examples.js?v=20261230m';

const FORBIDDEN_LEAK_PATTERN = /relaydesk/i;

const REQUIRED_TOP_LEVEL = [
  'id',
  'schemaVersion',
  'title',
  'tagline',
  'category',
  'defaultView',
  'brief',
  'requirements',
  'screens',
  'architecture',
  'apiContract',
  'tasks'
];

const BRIEF_FIELDS = [
  'problem',
  'targetUsers',
  'valueProposition',
  'coreGoals',
  'nonGoals',
  'successMetrics'
];

/** @type {object|null} */
let catalogCache = null;

function getCatalog() {
  if (catalogCache) return catalogCache;
  const raw = examplesCatalog && examplesCatalog.default ? examplesCatalog.default : examplesCatalog;
  const base = raw && typeof raw === 'object' ? raw : { schemaVersion: '2.0', examples: [] };
  const baseExamples = Array.isArray(base.examples) ? base.examples : [];
  const sprint10 = listSprint10GalleryExamples();
  const seen = new Set(baseExamples.map((ex) => String(ex?.id || '').toLowerCase()));
  const merged = [...baseExamples];
  for (const ex of sprint10) {
    const id = String(ex?.id || '').toLowerCase();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    merged.push(ex);
  }
  catalogCache = { ...base, examples: merged };
  return catalogCache;
}

/**
 * Deep-freeze an object graph for immutability guarantees in tests/consumers.
 * @param {any} value
 * @returns {any}
 */
function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) {
    return value;
  }
  Object.freeze(value);
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return value;
}

function collectStrings(value, out = []) {
  if (typeof value === 'string') {
    out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
    return out;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      collectStrings(key, out);
      collectStrings(value[key], out);
    }
  }
  return out;
}

function pushError(errors, message) {
  errors.push(message);
}

/**
 * Validate required Spec 2.0 structure AND referential cross-link integrity.
 * Explicitly rejects leaked/forbidden strings such as "relaydesk".
 *
 * @param {unknown} example
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateSpecV2Example(example) {
  const errors = [];

  if (!example || typeof example !== 'object' || Array.isArray(example)) {
    return { ok: false, errors: ['Example must be a non-null object'] };
  }

  for (const field of REQUIRED_TOP_LEVEL) {
    if (!(field in example) || example[field] === undefined || example[field] === null) {
      pushError(errors, `Missing required field: ${field}`);
    }
  }

  if (example.schemaVersion !== '2.0') {
    pushError(errors, `schemaVersion must be "2.0", got ${JSON.stringify(example.schemaVersion)}`);
  }

  if (example.defaultView !== 'brief_map') {
    pushError(errors, `defaultView must be "brief_map", got ${JSON.stringify(example.defaultView)}`);
  }

  const brief = example.brief;
  if (!brief || typeof brief !== 'object') {
    pushError(errors, 'brief must be an object');
  } else {
    for (const field of BRIEF_FIELDS) {
      if (!(field in brief)) pushError(errors, `brief.${field} is required`);
    }
    if (!Array.isArray(brief.coreGoals)) pushError(errors, 'brief.coreGoals must be an array');
    if (!Array.isArray(brief.nonGoals)) pushError(errors, 'brief.nonGoals must be an array');
    if (!Array.isArray(brief.successMetrics)) pushError(errors, 'brief.successMetrics must be an array');
  }

  const requirements = Array.isArray(example.requirements) ? example.requirements : null;
  if (!requirements) {
    pushError(errors, 'requirements must be an array');
  } else if (requirements.length === 0) {
    pushError(errors, 'requirements must not be empty');
  }

  const screens = Array.isArray(example.screens) ? example.screens : null;
  if (!screens) {
    pushError(errors, 'screens must be an array');
  } else if (screens.length === 0) {
    pushError(errors, 'screens must not be empty');
  }

  const architecture = example.architecture;
  if (!architecture || typeof architecture !== 'object') {
    pushError(errors, 'architecture must be an object');
  } else {
    if (!Array.isArray(architecture.nodes) || architecture.nodes.length === 0) {
      pushError(errors, 'architecture.nodes must be a non-empty array');
    }
    if (!Array.isArray(architecture.edges)) {
      pushError(errors, 'architecture.edges must be an array');
    }
    if (!Array.isArray(architecture.dataModels) || architecture.dataModels.length === 0) {
      pushError(errors, 'architecture.dataModels must be a non-empty array');
    }
  }

  const apiContract = example.apiContract;
  if (!apiContract || typeof apiContract !== 'object') {
    pushError(errors, 'apiContract must be an object');
  } else {
    if (!apiContract.basePath) pushError(errors, 'apiContract.basePath is required');
    if (!apiContract.authScheme) pushError(errors, 'apiContract.authScheme is required');
    if (!Array.isArray(apiContract.endpoints) || apiContract.endpoints.length === 0) {
      pushError(errors, 'apiContract.endpoints must be a non-empty array');
    }
  }

  const tasks = Array.isArray(example.tasks) ? example.tasks : null;
  if (!tasks) {
    pushError(errors, 'tasks must be an array');
  } else if (tasks.length === 0) {
    pushError(errors, 'tasks must not be empty');
  }

  // Forbidden leak scan across the entire example graph (keys + values).
  for (const text of collectStrings(example)) {
    if (FORBIDDEN_LEAK_PATTERN.test(text)) {
      pushError(errors, `Forbidden leaked string detected (relaydesk): "${text}"`);
      break;
    }
  }

  const reqIds = new Set();
  if (requirements) {
    for (const req of requirements) {
      if (!req || typeof req !== 'object') {
        pushError(errors, 'Each requirement must be an object');
        continue;
      }
      if (!req.id || !/^REQ-\d{3}$/.test(req.id)) {
        pushError(errors, `Invalid requirement id: ${JSON.stringify(req.id)}`);
      } else if (reqIds.has(req.id)) {
        pushError(errors, `Duplicate requirement id: ${req.id}`);
      } else {
        reqIds.add(req.id);
      }
      for (const field of ['title', 'description', 'priority', 'state']) {
        if (!req[field]) pushError(errors, `Requirement ${req.id || '?'} missing ${field}`);
      }
      if (!Array.isArray(req.acceptanceCriteria) || req.acceptanceCriteria.length === 0) {
        pushError(errors, `Requirement ${req.id || '?'} needs acceptanceCriteria[]`);
      }
      if (!Array.isArray(req.screenIds)) pushError(errors, `Requirement ${req.id || '?'} screenIds must be an array`);
      if (!Array.isArray(req.apiIds)) pushError(errors, `Requirement ${req.id || '?'} apiIds must be an array`);
      if (!Array.isArray(req.taskIds)) pushError(errors, `Requirement ${req.id || '?'} taskIds must be an array`);
    }
  }

  const screenIds = new Set();
  if (screens) {
    for (const screen of screens) {
      if (!screen || typeof screen !== 'object') {
        pushError(errors, 'Each screen must be an object');
        continue;
      }
      if (!screen.id || !/^SCR-\d{3}$/.test(screen.id)) {
        pushError(errors, `Invalid screen id: ${JSON.stringify(screen.id)}`);
      } else if (screenIds.has(screen.id)) {
        pushError(errors, `Duplicate screen id: ${screen.id}`);
      } else {
        screenIds.add(screen.id);
      }
      for (const field of ['name', 'route', 'purpose']) {
        if (!screen[field]) pushError(errors, `Screen ${screen.id || '?'} missing ${field}`);
      }
      if (!Array.isArray(screen.requirementIds)) {
        pushError(errors, `Screen ${screen.id || '?'} requirementIds must be an array`);
      } else {
        for (const rid of screen.requirementIds) {
          if (!reqIds.has(rid)) {
            pushError(errors, `Screen ${screen.id} references missing requirement ${rid}`);
          }
        }
      }
      if (!Array.isArray(screen.userFlowNextIds)) {
        pushError(errors, `Screen ${screen.id || '?'} userFlowNextIds must be an array`);
      }
      // userFlowNextIds resolved after all screen ids collected (second pass below)

      const wf = screen.wireframe;
      if (!wf || typeof wf !== 'object') {
        pushError(errors, `Screen ${screen.id || '?'} must include a structured wireframe`);
      } else {
        if (!wf.layout) pushError(errors, `Screen ${screen.id} wireframe.layout is required`);
        if (!Array.isArray(wf.components) || wf.components.length === 0) {
          pushError(errors, `Screen ${screen.id} wireframe.components must be a non-empty array`);
        } else {
          for (const comp of wf.components) {
            if (!comp || typeof comp !== 'object') {
              pushError(errors, `Screen ${screen.id} has an invalid wireframe component`);
              continue;
            }
            if (!Array.isArray(comp.requirementIds) || comp.requirementIds.length === 0) {
              pushError(errors, `Screen ${screen.id} component must reference requirementIds[]`);
            } else {
              for (const rid of comp.requirementIds) {
                if (!reqIds.has(rid)) {
                  pushError(
                    errors,
                    `Screen ${screen.id} wireframe component references missing requirement ${rid}`
                  );
                }
              }
            }
          }
        }
        if (!Array.isArray(wf.states) || wf.states.length === 0) {
          pushError(errors, `Screen ${screen.id} wireframe.states must be a non-empty array`);
        }
      }
    }

    // Second pass: userFlowNextIds → existing SCR-###
    for (const screen of screens) {
      if (!screen || !Array.isArray(screen.userFlowNextIds)) continue;
      for (const nextId of screen.userFlowNextIds) {
        if (!screenIds.has(nextId)) {
          pushError(errors, `Screen ${screen.id} userFlowNextIds references missing screen ${nextId}`);
        }
      }
    }
  }

  const nodeIds = new Set();
  if (architecture && Array.isArray(architecture.nodes)) {
    for (const node of architecture.nodes) {
      if (!node || typeof node !== 'object' || !node.id) {
        pushError(errors, 'Each architecture node must have an id');
        continue;
      }
      if (nodeIds.has(node.id)) {
        pushError(errors, `Duplicate architecture node id: ${node.id}`);
      } else {
        nodeIds.add(node.id);
      }
      for (const field of ['label', 'layer', 'tech', 'description']) {
        if (!node[field]) pushError(errors, `Architecture node ${node.id} missing ${field}`);
      }
    }
  }

  if (architecture && Array.isArray(architecture.edges)) {
    for (const edge of architecture.edges) {
      if (!edge || typeof edge !== 'object') {
        pushError(errors, 'Each architecture edge must be an object');
        continue;
      }
      if (!nodeIds.has(edge.from)) {
        pushError(errors, `Architecture edge.from references missing node ${edge.from}`);
      }
      if (!nodeIds.has(edge.to)) {
        pushError(errors, `Architecture edge.to references missing node ${edge.to}`);
      }
      if (!edge.protocol) pushError(errors, 'Architecture edge.protocol is required');
      if (!edge.label) pushError(errors, 'Architecture edge.label is required');
    }
  }

  if (architecture && Array.isArray(architecture.dataModels)) {
    for (const model of architecture.dataModels) {
      if (!model || typeof model !== 'object' || !model.name) {
        pushError(errors, 'Each dataModel must have a name');
        continue;
      }
      if (!Array.isArray(model.fields) || model.fields.length === 0) {
        pushError(errors, `dataModel ${model.name} fields must be a non-empty array`);
      }
      if (!Array.isArray(model.relations)) {
        pushError(errors, `dataModel ${model.name} relations must be an array`);
      }
    }
  }

  const apiIds = new Set();
  if (apiContract && Array.isArray(apiContract.endpoints)) {
    for (const ep of apiContract.endpoints) {
      if (!ep || typeof ep !== 'object') {
        pushError(errors, 'Each API endpoint must be an object');
        continue;
      }
      if (!ep.id || !/^API-\d{3}$/.test(ep.id)) {
        pushError(errors, `Invalid API endpoint id: ${JSON.stringify(ep.id)}`);
      } else if (apiIds.has(ep.id)) {
        pushError(errors, `Duplicate API endpoint id: ${ep.id}`);
      } else {
        apiIds.add(ep.id);
      }
      for (const field of ['method', 'path', 'summary']) {
        if (!ep[field]) pushError(errors, `API endpoint ${ep.id || '?'} missing ${field}`);
      }
      if (!ep.requestSchema || typeof ep.requestSchema !== 'object') {
        pushError(errors, `API endpoint ${ep.id || '?'} requestSchema is required`);
      }
      if (!ep.responseSchema || typeof ep.responseSchema !== 'object') {
        pushError(errors, `API endpoint ${ep.id || '?'} responseSchema is required`);
      }
      if (!Array.isArray(ep.requirementIds)) {
        pushError(errors, `API endpoint ${ep.id || '?'} requirementIds must be an array`);
      } else {
        for (const rid of ep.requirementIds) {
          if (!reqIds.has(rid)) {
            pushError(errors, `API endpoint ${ep.id} references missing requirement ${rid}`);
          }
        }
      }
    }
  }

  const taskIds = new Set();
  if (tasks) {
    for (const task of tasks) {
      if (!task || typeof task !== 'object') {
        pushError(errors, 'Each task must be an object');
        continue;
      }
      if (!task.id || !/^TASK-\d{3}$/.test(task.id)) {
        pushError(errors, `Invalid task id: ${JSON.stringify(task.id)}`);
      } else if (taskIds.has(task.id)) {
        pushError(errors, `Duplicate task id: ${task.id}`);
      } else {
        taskIds.add(task.id);
      }
      for (const field of ['title', 'description', 'estimate', 'agentPrompt']) {
        if (!task[field]) pushError(errors, `Task ${task.id || '?'} missing ${field}`);
      }
      if (!Array.isArray(task.requirementIds)) {
        pushError(errors, `Task ${task.id || '?'} requirementIds must be an array`);
      } else {
        for (const rid of task.requirementIds) {
          if (!reqIds.has(rid)) {
            pushError(errors, `Task ${task.id} references missing requirement ${rid}`);
          }
        }
      }
      if (!Array.isArray(task.screenIds)) {
        pushError(errors, `Task ${task.id || '?'} screenIds must be an array`);
      } else {
        for (const sid of task.screenIds) {
          if (!screenIds.has(sid)) {
            pushError(errors, `Task ${task.id} references missing screen ${sid}`);
          }
        }
      }
      if (!Array.isArray(task.apiIds)) {
        pushError(errors, `Task ${task.id || '?'} apiIds must be an array`);
      } else {
        for (const aid of task.apiIds) {
          if (!apiIds.has(aid)) {
            pushError(errors, `Task ${task.id} references missing API ${aid}`);
          }
        }
      }
    }
  }

  // Soft cross-check: requirement screenIds / apiIds / taskIds should resolve when present
  if (requirements) {
    for (const req of requirements) {
      if (!req) continue;
      if (Array.isArray(req.screenIds)) {
        for (const sid of req.screenIds) {
          if (!screenIds.has(sid)) {
            pushError(errors, `Requirement ${req.id} screenIds references missing screen ${sid}`);
          }
        }
      }
      if (Array.isArray(req.apiIds)) {
        for (const aid of req.apiIds) {
          if (!apiIds.has(aid)) {
            pushError(errors, `Requirement ${req.id} apiIds references missing API ${aid}`);
          }
        }
      }
      if (Array.isArray(req.taskIds)) {
        for (const tid of req.taskIds) {
          if (!taskIds.has(tid)) {
            pushError(errors, `Requirement ${req.id} taskIds references missing task ${tid}`);
          }
        }
      }
    }
  }

  if (example.goToMarket != null) {
    const gtm = example.goToMarket;
    if (typeof gtm !== 'object' || Array.isArray(gtm)) {
      pushError(errors, 'goToMarket must be an object when present');
    } else {
      for (const field of [
        'positioning',
        'icp',
        'acquisitionChannels',
        'seoGeoKeywordThemes',
        'launchChecklist'
      ]) {
        if (!(field in gtm)) pushError(errors, `goToMarket.${field} is required when goToMarket is present`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * @returns {object[]} shallow-copied list of Spec 2.0 examples
 */
export function listSpecV2Examples() {
  const catalog = getCatalog();
  const examples = Array.isArray(catalog.examples) ? catalog.examples : [];
  return examples.map((ex) => (ex && typeof ex === 'object' ? { ...ex } : ex));
}

/**
 * @param {string} id
 * @returns {object|null}
 */
export function getSpecV2Example(id) {
  if (!id) return null;
  const needle = String(id).toLowerCase();
  const match = listSpecV2Examples().find((ex) => ex && String(ex.id).toLowerCase() === needle);
  return match || null;
}

/**
 * Frozen snapshot of the catalog (useful for immutability assertions).
 * @returns {object}
 */
export function getSpecV2ExamplesCatalog() {
  const catalog = getCatalog();
  const clone =
    typeof structuredClone === 'function'
      ? structuredClone(catalog)
      : JSON.parse(JSON.stringify(catalog));
  return deepFreeze(clone);
}

const publicApi = Object.freeze({
  listSpecV2Examples,
  getSpecV2Example,
  validateSpecV2Example,
  getSpecV2ExamplesCatalog,
  FORBIDDEN_LEAK_PATTERN
});

try {
  if (typeof globalThis !== 'undefined') {
    globalThis.SpecifysSpecV2Examples = publicApi;
  }
} catch (_) {
  /* ignore */
}

export default publicApi;
