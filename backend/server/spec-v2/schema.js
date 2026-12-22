'use strict';

/**
 * Canonical specV2 schema + validator (Sprint 4 Wave 1 — S4-A).
 *
 * Single source of truth for the six core entities:
 *   brief, requirements[], screens[], architecture, apiContract, tasks[]
 * Optional add-on: goToMarket (null by default; not generated in core spec).
 *
 * Pure module — no Express / Firebase / Zod dependencies.
 */

const SCHEMA_VERSION = '2.0';
const DEFAULT_VIEW = 'brief-screen-map';

const REQ_ID_RE = /^REQ-\d{3,}$/;
const SCR_ID_RE = /^SCR-\d{3,}$/;
const API_ID_RE = /^API-\d{3,}$/;
const TASK_ID_RE = /^TASK-\d{3,}$/;

const REQUIREMENT_STATUSES = Object.freeze([
  'draft',
  'approved',
  'in_dev',
  'done',
  'verified'
]);

const TASK_STATUSES = Object.freeze(['todo', 'in_progress', 'review', 'done']);

/** Entity types accepted by PATCH /entities/:entityType/:entityId */
const PATCHABLE_ENTITY_TYPES = Object.freeze([
  'requirements',
  'screens',
  'apiContract',
  'tasks'
]);

function nowIso() {
  return new Date().toISOString();
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

/**
 * @param {string} path
 * @param {string} code
 * @param {string} message
 * @param {object} [extra]
 */
function err(path, code, message, extra = {}) {
  return { path, code, message, ...extra };
}

function padId(prefix, n) {
  return `${prefix}-${String(n).padStart(3, '0')}`;
}

function createEmptyBrief() {
  return {
    vision: '',
    targetUsers: '',
    problem: '',
    coreValue: '',
    successMetrics: [],
    constraints: []
  };
}

function createEmptyArchitecture() {
  return {
    nodes: [],
    edges: [],
    dataModels: []
  };
}

function createEmptyApiContract() {
  return {
    endpoints: []
  };
}

/**
 * Build a minimal valid specV2 document.
 * @param {object} [overrides]
 */
function createEmptySpecV2(overrides = {}) {
  const ts = nowIso();
  return {
    schemaVersion: SCHEMA_VERSION,
    version: 1,
    defaultView: DEFAULT_VIEW,
    createdAt: ts,
    updatedAt: ts,
    brief: createEmptyBrief(),
    requirements: [],
    screens: [],
    architecture: createEmptyArchitecture(),
    apiContract: createEmptyApiContract(),
    tasks: [],
    goToMarket: null,
    ...overrides
  };
}

/**
 * Validate a candidate specV2 document.
 * Returns structured errors for shape, ID format/uniqueness, and cross-links.
 *
 * @param {unknown} doc
 * @returns {{ valid: boolean, errors: Array<{ path: string, code: string, message: string }> }}
 */
function validateSpecV2(doc) {
  const errors = [];

  if (!isPlainObject(doc)) {
    return {
      valid: false,
      errors: [err('', 'INVALID_TYPE', 'specV2 document must be a plain object')]
    };
  }

  // ── Metadata ─────────────────────────────────────────────────────────────
  if (doc.schemaVersion !== SCHEMA_VERSION) {
    errors.push(
      err(
        'schemaVersion',
        'INVALID_SCHEMA_VERSION',
        `schemaVersion must be "${SCHEMA_VERSION}"`,
        { actual: doc.schemaVersion }
      )
    );
  }

  if (typeof doc.version !== 'number' || !Number.isFinite(doc.version) || doc.version < 1) {
    errors.push(
      err('version', 'INVALID_VERSION', 'version must be a finite number >= 1', {
        actual: doc.version
      })
    );
  }

  if (doc.defaultView !== undefined && doc.defaultView !== DEFAULT_VIEW) {
    // Soft: allow only the known default view for Wave 1.
    errors.push(
      err(
        'defaultView',
        'INVALID_DEFAULT_VIEW',
        `defaultView must be "${DEFAULT_VIEW}"`,
        { actual: doc.defaultView }
      )
    );
  }

  if (doc.createdAt !== undefined && typeof doc.createdAt !== 'string') {
    errors.push(err('createdAt', 'INVALID_TYPE', 'createdAt must be an ISO string when present'));
  }
  if (doc.updatedAt !== undefined && typeof doc.updatedAt !== 'string') {
    errors.push(err('updatedAt', 'INVALID_TYPE', 'updatedAt must be an ISO string when present'));
  }

  // ── Brief ────────────────────────────────────────────────────────────────
  if (!isPlainObject(doc.brief)) {
    errors.push(err('brief', 'MISSING_BRIEF', 'brief must be an object'));
  } else {
    for (const key of ['vision', 'targetUsers', 'problem', 'coreValue']) {
      if (typeof doc.brief[key] !== 'string') {
        errors.push(err(`brief.${key}`, 'INVALID_TYPE', `brief.${key} must be a string`));
      }
    }
    for (const key of ['successMetrics', 'constraints']) {
      if (!isStringArray(doc.brief[key])) {
        errors.push(
          err(`brief.${key}`, 'INVALID_TYPE', `brief.${key} must be an array of strings`)
        );
      }
    }
  }

  // ── Requirements ─────────────────────────────────────────────────────────
  const reqIds = new Set();
  if (!Array.isArray(doc.requirements)) {
    errors.push(err('requirements', 'INVALID_TYPE', 'requirements must be an array'));
  } else {
    doc.requirements.forEach((req, index) => {
      const path = `requirements[${index}]`;
      if (!isPlainObject(req)) {
        errors.push(err(path, 'INVALID_TYPE', 'requirement must be an object'));
        return;
      }
      if (!REQ_ID_RE.test(req.id || '')) {
        errors.push(
          err(`${path}.id`, 'INVALID_ID_FORMAT', 'requirement id must match REQ-###', {
            actual: req.id
          })
        );
      } else if (reqIds.has(req.id)) {
        errors.push(
          err(`${path}.id`, 'DUPLICATE_ID', `duplicate requirement id ${req.id}`, {
            id: req.id
          })
        );
      } else {
        reqIds.add(req.id);
      }

      if (!isNonEmptyString(req.title)) {
        errors.push(err(`${path}.title`, 'MISSING_FIELD', 'requirement title is required'));
      }
      if (typeof req.userStory !== 'string') {
        errors.push(err(`${path}.userStory`, 'INVALID_TYPE', 'userStory must be a string'));
      }
      if (!isStringArray(req.acceptanceCriteria)) {
        errors.push(
          err(
            `${path}.acceptanceCriteria`,
            'INVALID_TYPE',
            'acceptanceCriteria must be an array of strings'
          )
        );
      }
      if (req.priority !== undefined && typeof req.priority !== 'string') {
        errors.push(err(`${path}.priority`, 'INVALID_TYPE', 'priority must be a string'));
      }
      if (!REQUIREMENT_STATUSES.includes(req.status)) {
        errors.push(
          err(
            `${path}.status`,
            'INVALID_STATUS',
            `status must be one of: ${REQUIREMENT_STATUSES.join(', ')}`,
            { actual: req.status }
          )
        );
      }
      for (const linkKey of ['linkedScreenIds', 'linkedApiIds', 'linkedTaskIds']) {
        if (!isStringArray(req[linkKey])) {
          errors.push(
            err(`${path}.${linkKey}`, 'INVALID_TYPE', `${linkKey} must be an array of strings`)
          );
        }
      }
    });
  }

  // ── Screens ──────────────────────────────────────────────────────────────
  const scrIds = new Set();
  if (!Array.isArray(doc.screens)) {
    errors.push(err('screens', 'INVALID_TYPE', 'screens must be an array'));
  } else {
    doc.screens.forEach((screen, index) => {
      const path = `screens[${index}]`;
      if (!isPlainObject(screen)) {
        errors.push(err(path, 'INVALID_TYPE', 'screen must be an object'));
        return;
      }
      if (!SCR_ID_RE.test(screen.id || '')) {
        errors.push(
          err(`${path}.id`, 'INVALID_ID_FORMAT', 'screen id must match SCR-###', {
            actual: screen.id
          })
        );
      } else if (scrIds.has(screen.id)) {
        errors.push(
          err(`${path}.id`, 'DUPLICATE_ID', `duplicate screen id ${screen.id}`, {
            id: screen.id
          })
        );
      } else {
        scrIds.add(screen.id);
      }

      if (!isNonEmptyString(screen.name)) {
        errors.push(err(`${path}.name`, 'MISSING_FIELD', 'screen name is required'));
      }
      if (typeof screen.route !== 'string') {
        errors.push(err(`${path}.route`, 'INVALID_TYPE', 'route must be a string'));
      }
      if (typeof screen.purpose !== 'string') {
        errors.push(err(`${path}.purpose`, 'INVALID_TYPE', 'purpose must be a string'));
      }
      if (!isStringArray(screen.userFlowNextIds)) {
        errors.push(
          err(
            `${path}.userFlowNextIds`,
            'INVALID_TYPE',
            'userFlowNextIds must be an array of strings'
          )
        );
      }
      if (!isStringArray(screen.linkedReqIds)) {
        errors.push(
          err(`${path}.linkedReqIds`, 'INVALID_TYPE', 'linkedReqIds must be an array of strings')
        );
      }

      if (!isPlainObject(screen.wireframe)) {
        errors.push(err(`${path}.wireframe`, 'MISSING_WIREFRAME', 'wireframe must be an object'));
      } else {
        if (typeof screen.wireframe.layout !== 'string') {
          errors.push(
            err(`${path}.wireframe.layout`, 'INVALID_TYPE', 'wireframe.layout must be a string')
          );
        }
        if (!Array.isArray(screen.wireframe.components)) {
          errors.push(
            err(
              `${path}.wireframe.components`,
              'INVALID_TYPE',
              'wireframe.components must be an array'
            )
          );
        }
        if (!Array.isArray(screen.wireframe.states)) {
          errors.push(
            err(`${path}.wireframe.states`, 'INVALID_TYPE', 'wireframe.states must be an array')
          );
        }
      }
    });
  }

  // ── Architecture ─────────────────────────────────────────────────────────
  if (!isPlainObject(doc.architecture)) {
    errors.push(err('architecture', 'MISSING_ARCHITECTURE', 'architecture must be an object'));
  } else {
    for (const key of ['nodes', 'edges', 'dataModels']) {
      if (!Array.isArray(doc.architecture[key])) {
        errors.push(
          err(`architecture.${key}`, 'INVALID_TYPE', `architecture.${key} must be an array`)
        );
      }
    }
    if (Array.isArray(doc.architecture.nodes)) {
      doc.architecture.nodes.forEach((node, index) => {
        if (!isPlainObject(node) || !isNonEmptyString(node.id)) {
          errors.push(
            err(
              `architecture.nodes[${index}]`,
              'INVALID_NODE',
              'architecture node must be an object with id'
            )
          );
        }
      });
    }
    if (Array.isArray(doc.architecture.edges)) {
      doc.architecture.edges.forEach((edge, index) => {
        if (!isPlainObject(edge) || !isNonEmptyString(edge.from) || !isNonEmptyString(edge.to)) {
          errors.push(
            err(
              `architecture.edges[${index}]`,
              'INVALID_EDGE',
              'architecture edge must have from and to'
            )
          );
        }
      });
    }
    if (Array.isArray(doc.architecture.dataModels)) {
      doc.architecture.dataModels.forEach((model, index) => {
        const path = `architecture.dataModels[${index}]`;
        if (!isPlainObject(model) || !isNonEmptyString(model.name)) {
          errors.push(err(path, 'INVALID_DATA_MODEL', 'dataModel must have a name'));
          return;
        }
        if (model.fields !== undefined && !Array.isArray(model.fields)) {
          errors.push(err(`${path}.fields`, 'INVALID_TYPE', 'fields must be an array'));
        }
        if (model.relations !== undefined && !Array.isArray(model.relations)) {
          errors.push(err(`${path}.relations`, 'INVALID_TYPE', 'relations must be an array'));
        }
      });
    }
  }

  // ── API contract ─────────────────────────────────────────────────────────
  const apiIds = new Set();
  if (!isPlainObject(doc.apiContract)) {
    errors.push(err('apiContract', 'MISSING_API_CONTRACT', 'apiContract must be an object'));
  } else if (!Array.isArray(doc.apiContract.endpoints)) {
    errors.push(
      err('apiContract.endpoints', 'INVALID_TYPE', 'apiContract.endpoints must be an array')
    );
  } else {
    doc.apiContract.endpoints.forEach((ep, index) => {
      const path = `apiContract.endpoints[${index}]`;
      if (!isPlainObject(ep)) {
        errors.push(err(path, 'INVALID_TYPE', 'endpoint must be an object'));
        return;
      }
      if (!API_ID_RE.test(ep.id || '')) {
        errors.push(
          err(`${path}.id`, 'INVALID_ID_FORMAT', 'endpoint id must match API-###', {
            actual: ep.id
          })
        );
      } else if (apiIds.has(ep.id)) {
        errors.push(
          err(`${path}.id`, 'DUPLICATE_ID', `duplicate endpoint id ${ep.id}`, { id: ep.id })
        );
      } else {
        apiIds.add(ep.id);
      }

      if (!isNonEmptyString(ep.method)) {
        errors.push(err(`${path}.method`, 'MISSING_FIELD', 'endpoint method is required'));
      }
      if (!isNonEmptyString(ep.path)) {
        errors.push(err(`${path}.path`, 'MISSING_FIELD', 'endpoint path is required'));
      }
      if (ep.auth !== undefined && typeof ep.auth !== 'string' && typeof ep.auth !== 'boolean') {
        errors.push(err(`${path}.auth`, 'INVALID_TYPE', 'auth must be a string or boolean'));
      }
      if (ep.requestSchema !== undefined && !isPlainObject(ep.requestSchema) && ep.requestSchema !== null) {
        errors.push(
          err(`${path}.requestSchema`, 'INVALID_TYPE', 'requestSchema must be an object or null')
        );
      }
      if (
        ep.responseSchema !== undefined &&
        !isPlainObject(ep.responseSchema) &&
        ep.responseSchema !== null
      ) {
        errors.push(
          err(`${path}.responseSchema`, 'INVALID_TYPE', 'responseSchema must be an object or null')
        );
      }
      if (!isStringArray(ep.linkedReqIds)) {
        errors.push(
          err(`${path}.linkedReqIds`, 'INVALID_TYPE', 'linkedReqIds must be an array of strings')
        );
      }
    });
  }

  // ── Tasks ────────────────────────────────────────────────────────────────
  const taskIds = new Set();
  if (!Array.isArray(doc.tasks)) {
    errors.push(err('tasks', 'INVALID_TYPE', 'tasks must be an array'));
  } else {
    doc.tasks.forEach((task, index) => {
      const path = `tasks[${index}]`;
      if (!isPlainObject(task)) {
        errors.push(err(path, 'INVALID_TYPE', 'task must be an object'));
        return;
      }
      if (!TASK_ID_RE.test(task.id || '')) {
        errors.push(
          err(`${path}.id`, 'INVALID_ID_FORMAT', 'task id must match TASK-###', {
            actual: task.id
          })
        );
      } else if (taskIds.has(task.id)) {
        errors.push(
          err(`${path}.id`, 'DUPLICATE_ID', `duplicate task id ${task.id}`, { id: task.id })
        );
      } else {
        taskIds.add(task.id);
      }

      if (!isNonEmptyString(task.title)) {
        errors.push(err(`${path}.title`, 'MISSING_FIELD', 'task title is required'));
      }
      if (typeof task.description !== 'string') {
        errors.push(err(`${path}.description`, 'INVALID_TYPE', 'description must be a string'));
      }
      if (!TASK_STATUSES.includes(task.status)) {
        errors.push(
          err(
            `${path}.status`,
            'INVALID_STATUS',
            `status must be one of: ${TASK_STATUSES.join(', ')}`,
            { actual: task.status }
          )
        );
      }
      for (const linkKey of ['linkedReqIds', 'linkedScreenIds', 'linkedApiIds']) {
        if (!isStringArray(task[linkKey])) {
          errors.push(
            err(`${path}.${linkKey}`, 'INVALID_TYPE', `${linkKey} must be an array of strings`)
          );
        }
      }
      if (task.agentBriefSeed !== undefined && typeof task.agentBriefSeed !== 'string') {
        errors.push(
          err(`${path}.agentBriefSeed`, 'INVALID_TYPE', 'agentBriefSeed must be a string')
        );
      }
    });
  }

  // ── Optional goToMarket ──────────────────────────────────────────────────
  if (doc.goToMarket !== null && doc.goToMarket !== undefined) {
    if (!isPlainObject(doc.goToMarket)) {
      errors.push(
        err('goToMarket', 'INVALID_TYPE', 'goToMarket must be null or an object')
      );
    } else {
      if (doc.goToMarket.market !== undefined && !isPlainObject(doc.goToMarket.market)) {
        errors.push(err('goToMarket.market', 'INVALID_TYPE', 'goToMarket.market must be an object'));
      }
      if (doc.goToMarket.seoGeo !== undefined && !isPlainObject(doc.goToMarket.seoGeo)) {
        errors.push(err('goToMarket.seoGeo', 'INVALID_TYPE', 'goToMarket.seoGeo must be an object'));
      }
      if (
        doc.goToMarket.generatedAt !== undefined &&
        typeof doc.goToMarket.generatedAt !== 'string'
      ) {
        errors.push(
          err('goToMarket.generatedAt', 'INVALID_TYPE', 'generatedAt must be an ISO string')
        );
      }
    }
  }

  // ── Cross-reference integrity ────────────────────────────────────────────
  if (Array.isArray(doc.requirements)) {
    doc.requirements.forEach((req, index) => {
      if (!isPlainObject(req)) return;
      const path = `requirements[${index}]`;
      (req.linkedScreenIds || []).forEach((id, i) => {
        if (!SCR_ID_RE.test(id)) {
          errors.push(
            err(`${path}.linkedScreenIds[${i}]`, 'INVALID_LINK_FORMAT', `invalid SCR id ${id}`)
          );
        } else if (!scrIds.has(id)) {
          errors.push(
            err(`${path}.linkedScreenIds[${i}]`, 'DANGLING_LINK', `linked screen ${id} not found`, {
              id
            })
          );
        }
      });
      (req.linkedApiIds || []).forEach((id, i) => {
        if (!API_ID_RE.test(id)) {
          errors.push(
            err(`${path}.linkedApiIds[${i}]`, 'INVALID_LINK_FORMAT', `invalid API id ${id}`)
          );
        } else if (!apiIds.has(id)) {
          errors.push(
            err(`${path}.linkedApiIds[${i}]`, 'DANGLING_LINK', `linked API ${id} not found`, {
              id
            })
          );
        }
      });
      (req.linkedTaskIds || []).forEach((id, i) => {
        if (!TASK_ID_RE.test(id)) {
          errors.push(
            err(`${path}.linkedTaskIds[${i}]`, 'INVALID_LINK_FORMAT', `invalid TASK id ${id}`)
          );
        } else if (!taskIds.has(id)) {
          errors.push(
            err(`${path}.linkedTaskIds[${i}]`, 'DANGLING_LINK', `linked task ${id} not found`, {
              id
            })
          );
        }
      });
    });
  }

  if (Array.isArray(doc.screens)) {
    doc.screens.forEach((screen, index) => {
      if (!isPlainObject(screen)) return;
      const path = `screens[${index}]`;
      (screen.linkedReqIds || []).forEach((id, i) => {
        if (!REQ_ID_RE.test(id)) {
          errors.push(
            err(`${path}.linkedReqIds[${i}]`, 'INVALID_LINK_FORMAT', `invalid REQ id ${id}`)
          );
        } else if (!reqIds.has(id)) {
          errors.push(
            err(`${path}.linkedReqIds[${i}]`, 'DANGLING_LINK', `linked requirement ${id} not found`, {
              id
            })
          );
        }
      });
      (screen.userFlowNextIds || []).forEach((id, i) => {
        if (!SCR_ID_RE.test(id)) {
          errors.push(
            err(`${path}.userFlowNextIds[${i}]`, 'INVALID_LINK_FORMAT', `invalid SCR id ${id}`)
          );
        } else if (!scrIds.has(id)) {
          errors.push(
            err(
              `${path}.userFlowNextIds[${i}]`,
              'DANGLING_LINK',
              `userFlow next screen ${id} not found`,
              { id }
            )
          );
        }
      });
    });
  }

  if (isPlainObject(doc.apiContract) && Array.isArray(doc.apiContract.endpoints)) {
    doc.apiContract.endpoints.forEach((ep, index) => {
      if (!isPlainObject(ep)) return;
      const path = `apiContract.endpoints[${index}]`;
      (ep.linkedReqIds || []).forEach((id, i) => {
        if (!REQ_ID_RE.test(id)) {
          errors.push(
            err(`${path}.linkedReqIds[${i}]`, 'INVALID_LINK_FORMAT', `invalid REQ id ${id}`)
          );
        } else if (!reqIds.has(id)) {
          errors.push(
            err(`${path}.linkedReqIds[${i}]`, 'DANGLING_LINK', `linked requirement ${id} not found`, {
              id
            })
          );
        }
      });
    });
  }

  if (Array.isArray(doc.tasks)) {
    doc.tasks.forEach((task, index) => {
      if (!isPlainObject(task)) return;
      const path = `tasks[${index}]`;
      (task.linkedReqIds || []).forEach((id, i) => {
        if (!REQ_ID_RE.test(id)) {
          errors.push(
            err(`${path}.linkedReqIds[${i}]`, 'INVALID_LINK_FORMAT', `invalid REQ id ${id}`)
          );
        } else if (!reqIds.has(id)) {
          errors.push(
            err(`${path}.linkedReqIds[${i}]`, 'DANGLING_LINK', `linked requirement ${id} not found`, {
              id
            })
          );
        }
      });
      (task.linkedScreenIds || []).forEach((id, i) => {
        if (!SCR_ID_RE.test(id)) {
          errors.push(
            err(`${path}.linkedScreenIds[${i}]`, 'INVALID_LINK_FORMAT', `invalid SCR id ${id}`)
          );
        } else if (!scrIds.has(id)) {
          errors.push(
            err(`${path}.linkedScreenIds[${i}]`, 'DANGLING_LINK', `linked screen ${id} not found`, {
              id
            })
          );
        }
      });
      (task.linkedApiIds || []).forEach((id, i) => {
        if (!API_ID_RE.test(id)) {
          errors.push(
            err(`${path}.linkedApiIds[${i}]`, 'INVALID_LINK_FORMAT', `invalid API id ${id}`)
          );
        } else if (!apiIds.has(id)) {
          errors.push(
            err(`${path}.linkedApiIds[${i}]`, 'DANGLING_LINK', `linked API ${id} not found`, {
              id
            })
          );
        }
      });
    });
  }

  return { valid: errors.length === 0, errors };
}

module.exports = {
  SCHEMA_VERSION,
  DEFAULT_VIEW,
  REQ_ID_RE,
  SCR_ID_RE,
  API_ID_RE,
  TASK_ID_RE,
  REQUIREMENT_STATUSES,
  TASK_STATUSES,
  PATCHABLE_ENTITY_TYPES,
  padId,
  nowIso,
  createEmptyBrief,
  createEmptyArchitecture,
  createEmptyApiContract,
  createEmptySpecV2,
  validateSpecV2
};
