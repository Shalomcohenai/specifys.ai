/**
 * Living AI Refinement Engine (Sprint 2 Wave 1)
 *
 * Targeted section/requirement refinement, change-impact preview, version
 * snapshots, and chat "Apply to Spec" mutations.
 *
 * Version schema (Firestore subcollection — avoids the 1 MiB parent-doc limit):
 *   specs/{specId}/versions/{versionId}
 *   {
 *     id: string,
 *     timestamp: string (ISO),
 *     actor: string (userId),
 *     label: string,
 *     sectionKey: string | null,
 *     previousPayload: object,   // fields restored on restore
 *     createdAt: Timestamp
 *   }
 *
 * All OpenAI calls use the Responses API + resolveAuxModel()/resolveChatModel()
 * (default gpt-5-mini). Never Assistants API / gpt-4o-mini.
 */

const { resolveAuxModel, resolveChatModel } = require('./openai-model-config');
const { logger } = require('./logger');

const SECTION_KEYS = Object.freeze([
  'overview',
  'technical',
  'market',
  'design',
  'architecture',
  'visibility',
  'prompts'
]);

const SUGGESTED_ACTION_TYPES = Object.freeze([
  'add_requirement',
  'update_section',
  'add_task'
]);

const MAX_INSTRUCTION_CHARS = 4000;
const MAX_LABEL_CHARS = 200;
const MAX_VERSIONS_RETURNED = 100;
/** Cap previousPayload size when serializing (bytes, approximate). */
const MAX_PAYLOAD_JSON_CHARS = 900_000;

/** proposedContent may be a string or a structured object (section JSON). */
const PROPOSED_CONTENT_SCHEMA = {
  anyOf: [
    { type: 'string' },
    { type: 'object', additionalProperties: true }
  ]
};

const IMPACT_PREVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    summary: { type: 'string' },
    proposedContent: PROPOSED_CONTENT_SCHEMA,
    affectedSections: {
      type: 'array',
      items: { type: 'string' }
    },
    affectedTasks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          title: { type: 'string' },
          reason: { type: 'string' }
        },
        required: ['title', 'reason']
      }
    },
    warnings: {
      type: 'array',
      items: { type: 'string' }
    }
  },
  required: ['summary', 'proposedContent', 'affectedSections', 'affectedTasks', 'warnings']
};

const REFINE_SECTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    proposedContent: PROPOSED_CONTENT_SCHEMA,
    summary: { type: 'string' }
  },
  required: ['proposedContent', 'summary']
};

const CHAT_ACTIONS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    reply: { type: 'string' },
    suggestedActions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          type: { type: 'string', enum: SUGGESTED_ACTION_TYPES },
          title: { type: 'string' },
          summary: { type: 'string' },
          payload: { type: 'object', additionalProperties: true }
        },
        required: ['id', 'type', 'title', 'summary', 'payload']
      }
    }
  },
  required: ['reply', 'suggestedActions']
};

function isSectionKey(key) {
  return typeof key === 'string' && SECTION_KEYS.includes(key);
}

function parseJsonLoose(text) {
  if (!text || typeof text !== 'string') return null;
  let str = text.trim();
  const fenced = str.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) str = fenced[1].trim();
  try {
    return JSON.parse(str);
  } catch (_) {
    const start = str.indexOf('{');
    const end = str.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(str.slice(start, end + 1));
      } catch (__) {
        return null;
      }
    }
    return null;
  }
}

function truncateForContext(value, maxChars = 6000) {
  if (value == null) return null;
  if (typeof value === 'string') {
    return value.length > maxChars ? `${value.slice(0, maxChars)}…` : value;
  }
  try {
    const json = JSON.stringify(value);
    if (json.length <= maxChars) return value;
    return JSON.parse(JSON.stringify(value, null, 0).slice(0, maxChars));
  } catch (_) {
    return String(value).slice(0, maxChars);
  }
}

/**
 * Extract structured requirements from overview / requirements field.
 * @param {object} specData
 * @returns {Array<object>}
 */
function extractRequirements(specData) {
  if (!specData || typeof specData !== 'object') return [];
  if (Array.isArray(specData.requirements)) {
    return specData.requirements.filter(Boolean).map(normalizeRequirement);
  }

  let overview = specData.overview;
  if (typeof overview === 'string') {
    const parsed = parseJsonLoose(overview);
    if (parsed && typeof parsed === 'object') overview = parsed.overview || parsed;
  }
  if (!overview || typeof overview !== 'object') return [];

  const out = [];
  if (Array.isArray(overview.epics)) {
    for (const epic of overview.epics) {
      if (!epic) continue;
      const epicId = String(epic.id || epic.name || '').trim();
      if (Array.isArray(epic.stories)) {
        for (const story of epic.stories) {
          if (!story) continue;
          out.push(
            normalizeRequirement({
              id: String(story.id || `${epicId}:${story.title || ''}`),
              title: story.title || story.name || 'Requirement',
              description: story.description || '',
              epic: epic.name || epicId || null
            })
          );
        }
      } else {
        out.push(
          normalizeRequirement({
            id: epicId || epic.name,
            title: epic.name || 'Epic',
            description: epic.description || ''
          })
        );
      }
    }
  }
  if (Array.isArray(overview.coreFeaturesOverview)) {
    overview.coreFeaturesOverview.forEach((f, i) => {
      out.push(
        normalizeRequirement({
          id: `feature-${i}`,
          title: typeof f === 'string' ? f : f?.name || `Feature ${i + 1}`,
          description: typeof f === 'string' ? f : f?.description || ''
        })
      );
    });
  }
  return out;
}

function normalizeRequirement(r) {
  if (!r || typeof r !== 'object') {
    return { id: `req-${Date.now()}`, title: String(r || 'Requirement'), description: '' };
  }
  return {
    id: String(r.id || r.title || `req-${Date.now()}`).slice(0, 120),
    title: String(r.title || r.name || 'Requirement').slice(0, 300),
    description: String(r.description || r.summary || '').slice(0, 4000),
    epic: r.epic != null ? String(r.epic) : null
  };
}

/**
 * @param {object} specData
 * @returns {Array<{id:string,title:string,status:string}>}
 */
function extractTasks(specData) {
  if (!specData || !Array.isArray(specData.tasks)) return [];
  return specData.tasks.filter(Boolean).map((t, i) => ({
    id: String(t.id || `task-${i}`),
    title: String(t.title || t.name || 'Task'),
    status: String(t.status || 'todo'),
    reason: t.reason != null ? String(t.reason) : undefined
  }));
}

/**
 * Stable, cache-friendly workspace context for project chat.
 * Keep ordering/keys stable so prompt prefixes hash consistently.
 * @param {object} specData
 * @returns {string}
 */
function buildWorkspaceContext(specData) {
  const data = specData || {};
  const overview =
    typeof data.overview === 'string'
      ? data.overview
      : data.overview
        ? JSON.stringify(data.overview)
        : '';
  const architecture =
    typeof data.architecture === 'string'
      ? data.architecture
      : data.architecture
        ? JSON.stringify(data.architecture)
        : '';
  const requirements = extractRequirements(data);
  const tasks = extractTasks(data);

  const payload = {
    title: data.title || '',
    overview: truncateForContext(overview, 5000),
    requirements: requirements.slice(0, 40).map((r) => ({
      id: r.id,
      title: r.title,
      description: truncateForContext(r.description, 400)
    })),
    architectureSummary: truncateForContext(architecture, 3000),
    tasks: tasks.slice(0, 40).map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status
    }))
  };

  return (
    'PROJECT WORKSPACE CONTEXT (authoritative live state — prefer this over stale file_search when they conflict):\n' +
    JSON.stringify(payload)
  );
}

/**
 * Project-aware chat instructions: stable base + live workspace appendix.
 * @param {object} specData
 * @param {string} [baseInstructions]
 * @returns {string}
 */
function buildProjectAwareInstructions(specData, baseInstructions) {
  const base =
    (baseInstructions && String(baseInstructions).trim()) ||
    'You are a helpful assistant for a living application specification workspace.';
  const context = buildWorkspaceContext(specData);
  return `${base}

When helpful, you may propose concrete workspace edits as suggestedActions.
Always respond as JSON with keys:
- reply (string, markdown-friendly answer for the user)
- suggestedActions (array of { id, type, title, summary, payload })
  type must be one of: add_requirement | update_section | add_task
  payload shapes:
    add_requirement: { title, description?, sectionKey? }
    update_section: { sectionKey, content }
    add_task: { title, status?, reason? }
If no edit is appropriate, return suggestedActions: [].

${context}`;
}

/**
 * Normalize / fall back suggestedActions from model output or plain text.
 * @param {string|object} response
 * @returns {{ reply: string, suggestedActions: Array<object> }}
 */
function parseChatResponseWithActions(response) {
  if (response && typeof response === 'object' && !Array.isArray(response)) {
    const reply = String(response.reply || response.response || response.message || '').trim();
    const actions = normalizeSuggestedActions(response.suggestedActions);
    if (reply) return { reply, suggestedActions: actions };
  }

  const text = typeof response === 'string' ? response : String(response?.response || '');
  const parsed = parseJsonLoose(text);
  if (parsed && typeof parsed === 'object') {
    const reply = String(parsed.reply || parsed.response || parsed.message || '').trim();
    if (reply) {
      return {
        reply,
        suggestedActions: normalizeSuggestedActions(parsed.suggestedActions)
      };
    }
  }

  return {
    reply: text,
    suggestedActions: []
  };
}

function normalizeSuggestedActions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a) => a && typeof a === 'object')
    .slice(0, 8)
    .map((a, i) => {
      const type = SUGGESTED_ACTION_TYPES.includes(a.type) ? a.type : null;
      if (!type) return null;
      return {
        id: String(a.id || `action-${Date.now()}-${i}`).slice(0, 80),
        type,
        title: String(a.title || type).slice(0, 200),
        summary: String(a.summary || a.title || '').slice(0, 500),
        payload: a.payload && typeof a.payload === 'object' ? a.payload : {}
      };
    })
    .filter(Boolean);
}

function getSectionContent(specData, sectionKey) {
  if (!specData || !isSectionKey(sectionKey)) return null;
  return specData[sectionKey] != null ? specData[sectionKey] : null;
}

function findRequirement(specData, requirementId) {
  if (!requirementId) return null;
  const reqs = extractRequirements(specData);
  return reqs.find((r) => r.id === requirementId) || null;
}

/**
 * Normalize impact-preview body: accept legacy shape OR PR #77 UI shape.
 * @param {object} body
 * @returns {{
 *   sectionKey: string|null,
 *   requirementId: string|undefined,
 *   instruction: string,
 *   currentSpec: object|undefined,
 *   proposedChange: object|null,
 *   contextRequirements: Array|null,
 *   sourceShape: 'legacy'|'ui'
 * }}
 */
function normalizeImpactPreviewRequest(body = {}) {
  const hasUiShape =
    body &&
    (body.targetType === 'requirement' ||
      body.targetType === 'section' ||
      (body.proposedChange && typeof body.proposedChange === 'object'));

  if (hasUiShape) {
    const targetType = body.targetType === 'section' ? 'section' : 'requirement';
    const targetId =
      body.targetId != null && String(body.targetId).trim()
        ? String(body.targetId).trim()
        : '';
    const context = body.context && typeof body.context === 'object' ? body.context : {};
    const proposedChange =
      body.proposedChange && typeof body.proposedChange === 'object' ? body.proposedChange : {};

    const contextSection =
      typeof context.sectionKey === 'string' && context.sectionKey.trim()
        ? context.sectionKey.trim()
        : null;
    const sectionKey =
      contextSection ||
      (targetType === 'section' ? targetId || 'overview' : 'overview');

    const requirementId =
      targetType === 'requirement' && targetId ? targetId : undefined;

    const instruction =
      (typeof proposedChange.instruction === 'string' && proposedChange.instruction.trim()) ||
      (typeof proposedChange.description === 'string' && proposedChange.description.trim()) ||
      (typeof proposedChange.content === 'string' && proposedChange.content.trim()) ||
      (typeof body.instruction === 'string' && body.instruction.trim()) ||
      'Evaluate impact of proposed change';

    return {
      sectionKey,
      requirementId,
      instruction,
      currentSpec:
        body.currentSpec && typeof body.currentSpec === 'object' ? body.currentSpec : undefined,
      proposedChange,
      contextRequirements: Array.isArray(context.requirements) ? context.requirements : null,
      sourceShape: 'ui'
    };
  }

  const requirementId =
    typeof body.requirementId === 'string' && body.requirementId.trim()
      ? body.requirementId.trim()
      : undefined;

  return {
    sectionKey: typeof body.sectionKey === 'string' ? body.sectionKey.trim() : null,
    requirementId,
    instruction: typeof body.instruction === 'string' ? body.instruction : '',
    currentSpec:
      body.currentSpec && typeof body.currentSpec === 'object' ? body.currentSpec : undefined,
    proposedChange: null,
    contextRequirements: null,
    sourceShape: 'legacy'
  };
}

/**
 * Normalize refine-section body: accept legacy shape OR PR #77 UI shape.
 * @param {object} body
 * @returns {object}
 */
function normalizeRefineSectionRequest(body = {}) {
  const hasUiShape =
    body &&
    (body.targetType === 'requirement' ||
      body.targetType === 'section' ||
      body.applyMode === 'preview' ||
      body.applyMode === 'apply' ||
      (body.current && typeof body.current === 'object' && !body.sectionKey));

  const applyMode = body.applyMode === 'preview' ? 'preview' : 'apply';

  if (hasUiShape && (body.targetType || body.targetId || body.current || body.applyMode)) {
    const targetType = body.targetType === 'section' ? 'section' : 'requirement';
    const targetId =
      body.targetId != null && String(body.targetId).trim()
        ? String(body.targetId).trim()
        : '';

    // Prefer explicit sectionKey when also provided (dual-shape clients).
    let sectionKey =
      typeof body.sectionKey === 'string' && body.sectionKey.trim()
        ? body.sectionKey.trim()
        : null;
    if (!sectionKey) {
      sectionKey = targetType === 'section' ? targetId || 'overview' : 'overview';
    }

    let requirementId =
      typeof body.requirementId === 'string' && body.requirementId.trim()
        ? body.requirementId.trim()
        : undefined;
    if (!requirementId && targetType === 'requirement' && targetId) {
      requirementId = targetId;
    }

    const current = body.current && typeof body.current === 'object' ? body.current : null;
    let proposedContent =
      body.proposedContent !== undefined ? body.proposedContent : undefined;
    // When UI sends `current` without proposedContent, treat current as the live content hint
    // for the model (not auto-applied unless applyMode=apply with proposedContent).

    return {
      sectionKey,
      requirementId,
      instruction: typeof body.instruction === 'string' ? body.instruction : '',
      proposedContent,
      label:
        typeof body.label === 'string' && body.label.trim() ? body.label.trim() : undefined,
      current,
      applyMode,
      sourceShape: 'ui'
    };
  }

  return {
    sectionKey: typeof body.sectionKey === 'string' ? body.sectionKey.trim() : null,
    requirementId:
      typeof body.requirementId === 'string' && body.requirementId.trim()
        ? body.requirementId.trim()
        : undefined,
    instruction: typeof body.instruction === 'string' ? body.instruction : '',
    proposedContent: body.proposedContent !== undefined ? body.proposedContent : undefined,
    label: typeof body.label === 'string' && body.label.trim() ? body.label.trim() : undefined,
    current: null,
    applyMode,
    sourceShape: 'legacy'
  };
}

/**
 * Build PR #77 UI-compatible preview alias from engine impact result.
 * @param {{ summary: string, affectedSections: string[], affectedTasks: Array<{title:string,reason:string}>, warnings: string[] }} preview
 * @returns {{ summary: string, impacts: Array<object>, riskLevel: string, suggestedFollowUps: string[] }}
 */
function buildUiImpactPreviewAlias(preview) {
  const summary = String(preview?.summary || '').trim();
  const warnings = Array.isArray(preview?.warnings) ? preview.warnings.map(String) : [];
  const impacts = [];

  for (const section of Array.isArray(preview?.affectedSections) ? preview.affectedSections : []) {
    const artifact = String(section);
    impacts.push({
      artifact,
      id: artifact,
      changeType: 'modify',
      detail: `Section "${artifact}" is likely affected by this change.`
    });
  }

  for (const task of Array.isArray(preview?.affectedTasks) ? preview.affectedTasks : []) {
    if (!task) continue;
    impacts.push({
      artifact: 'task',
      id: undefined,
      changeType: 'risk',
      detail: `${task.title || 'Task'}: ${task.reason || 'May need updates'}`.trim()
    });
  }

  for (const warning of warnings) {
    impacts.push({
      artifact: 'requirement',
      changeType: 'risk',
      detail: warning
    });
  }

  return {
    summary,
    impacts,
    riskLevel: warnings.length > 0 ? 'medium' : 'low',
    suggestedFollowUps: warnings
  };
}

/**
 * Normalize appliedContent into PR #77 `refined` object shape.
 * @param {*} appliedContent
 * @param {object|null} [current]
 * @returns {object}
 */
function buildUiRefinedAlias(appliedContent, current = null) {
  if (appliedContent && typeof appliedContent === 'object' && !Array.isArray(appliedContent)) {
    return {
      title: appliedContent.title,
      description: appliedContent.description,
      acceptanceCriteria: appliedContent.acceptanceCriteria,
      content: appliedContent.content,
      status: appliedContent.status,
      priority: appliedContent.priority,
      ...appliedContent
    };
  }

  const content =
    appliedContent == null
      ? current?.content != null
        ? current.content
        : ''
      : String(appliedContent);

  return {
    title: current?.title,
    description: current?.description,
    acceptanceCriteria: Array.isArray(current?.acceptanceCriteria)
      ? current.acceptanceCriteria
      : undefined,
    content,
    status: current?.status,
    priority: current?.priority
  };
}

function clampPayload(previousPayload) {
  try {
    const json = JSON.stringify(previousPayload);
    if (json.length <= MAX_PAYLOAD_JSON_CHARS) return previousPayload;
    return {
      _truncated: true,
      _note: 'previousPayload truncated to protect Firestore limits',
      keys: Object.keys(previousPayload || {}),
      preview: json.slice(0, 50_000)
    };
  } catch (_) {
    return { _error: 'unserializable previousPayload' };
  }
}

function newVersionId() {
  return `ver_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function newRequirementId() {
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function newTaskId() {
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

class LivingAiRefinementService {
  /**
   * @param {{ db: object, admin: object, openaiStorage?: object|null, fetchFn?: Function }} deps
   */
  constructor(deps = {}) {
    if (!deps.db || !deps.admin) {
      throw new Error('LivingAiRefinementService requires db and admin');
    }
    this.db = deps.db;
    this.admin = deps.admin;
    this.openaiStorage = deps.openaiStorage || null;
    this.fetchFn = deps.fetchFn || null;
    this.apiKey = deps.apiKey || process.env.OPENAI_API_KEY || null;
  }

  versionsRef(specId) {
    return this.db.collection('specs').doc(specId).collection('versions');
  }

  /**
   * @param {string} specId
   * @param {string} userId
   * @returns {Promise<{ id: string, data: object }>}
   */
  async verifySpecOwnership(specId, userId) {
    if (!specId || !userId) {
      const err = new Error('Missing specId or userId');
      err.statusCode = 400;
      err.code = 'MISSING_REQUIRED_FIELD';
      throw err;
    }
    const specDoc = await this.db.collection('specs').doc(specId).get();
    if (!specDoc.exists) {
      const err = new Error('Spec not found');
      err.statusCode = 404;
      err.code = 'RESOURCE_NOT_FOUND';
      throw err;
    }
    const data = specDoc.data();
    if (data.userId !== userId) {
      const err = new Error('Unauthorized: User does not own this spec');
      err.statusCode = 403;
      err.code = 'FORBIDDEN';
      throw err;
    }
    return { id: specDoc.id, data };
  }

  /**
   * Call OpenAI Responses API with structured JSON output.
   * Prefer openaiStorage.createJsonResponse when available.
   * @param {{ instructions: string, input: string, schema: object, schemaName: string, model?: string }} opts
   * @returns {Promise<object>}
   */
  async createStructuredJson(opts) {
    const model = resolveAuxModel(opts.model);
    if (this.openaiStorage && typeof this.openaiStorage.createJsonResponse === 'function') {
      return this.openaiStorage.createJsonResponse({
        instructions: opts.instructions,
        input: opts.input,
        schema: opts.schema,
        schemaName: opts.schemaName,
        model
      });
    }

    if (!this.apiKey) {
      throw new Error('OpenAI not configured');
    }

    const fetchFn =
      this.fetchFn ||
      (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
    if (!fetchFn) {
      throw new Error('fetch is not available for OpenAI Responses API');
    }

    const body = {
      model,
      instructions: opts.instructions,
      input: [{ role: 'user', content: opts.input }],
      text: {
        format: {
          type: 'json_schema',
          name: opts.schemaName,
          strict: false,
          schema: opts.schema
        }
      },
      store: false
    };

    const response = await fetchFn('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Responses API failed: ${errorText}`);
    }

    const data = await response.json();
    const text =
      (this.openaiStorage && this.openaiStorage.extractResponseText
        ? this.openaiStorage.extractResponseText(data)
        : data.output_text) || '';
    const parsed = parseJsonLoose(text);
    if (!parsed) {
      throw new Error('Failed to parse structured JSON from Responses API');
    }
    return parsed;
  }

  /**
   * Save a lightweight version snapshot before mutating the spec.
   * @param {string} specId
   * @param {{ actor: string, label?: string, sectionKey?: string|null, previousPayload: object }} opts
   * @returns {Promise<object>}
   */
  async createVersionSnapshot(specId, opts) {
    const id = newVersionId();
    const timestamp = new Date().toISOString();
    const record = {
      id,
      timestamp,
      actor: String(opts.actor || 'unknown'),
      label: String(opts.label || 'snapshot').slice(0, MAX_LABEL_CHARS),
      sectionKey: opts.sectionKey && isSectionKey(opts.sectionKey) ? opts.sectionKey : null,
      previousPayload: clampPayload(opts.previousPayload || {}),
      createdAt: this.admin.firestore.FieldValue.serverTimestamp()
    };
    await this.versionsRef(specId).doc(id).set(record);
    logger.debug({ specId, versionId: id, sectionKey: record.sectionKey }, '[living-ai] version snapshot saved');
    return {
      id: record.id,
      timestamp: record.timestamp,
      actor: record.actor,
      label: record.label,
      sectionKey: record.sectionKey
    };
  }

  /**
   * @param {string} specId
   * @returns {Promise<Array<object>}
   */
  async listVersions(specId) {
    const snap = await this.versionsRef(specId)
      .orderBy('timestamp', 'desc')
      .limit(MAX_VERSIONS_RETURNED)
      .get();

    return snap.docs.map((doc) => {
      const d = doc.data() || {};
      return {
        id: d.id || doc.id,
        timestamp: d.timestamp || null,
        actor: d.actor || null,
        label: d.label || null,
        sectionKey: d.sectionKey ?? null
      };
    });
  }

  /**
   * Restore a version. Saves a pre-restore snapshot first so restore is reversible.
   * @param {string} specId
   * @param {string} versionId
   * @param {string} actor
   * @returns {Promise<object>}
   */
  async restoreVersion(specId, versionId, actor) {
    const versionDoc = await this.versionsRef(specId).doc(versionId).get();
    if (!versionDoc.exists) {
      const err = new Error('Version not found');
      err.statusCode = 404;
      err.code = 'RESOURCE_NOT_FOUND';
      throw err;
    }
    const version = versionDoc.data();
    const previousPayload = version.previousPayload;
    if (!previousPayload || typeof previousPayload !== 'object' || previousPayload._truncated) {
      const err = new Error('Version payload cannot be restored');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    const specDoc = await this.db.collection('specs').doc(specId).get();
    const current = specDoc.data() || {};
    const keys = Object.keys(previousPayload).filter((k) => !k.startsWith('_'));
    const currentPayload = {};
    for (const key of keys) {
      currentPayload[key] = current[key] != null ? current[key] : null;
    }

    const safetySnapshot = await this.createVersionSnapshot(specId, {
      actor,
      label: `pre-restore:${version.label || versionId}`,
      sectionKey: version.sectionKey || null,
      previousPayload: currentPayload
    });

    const updateData = {
      ...previousPayload,
      updatedAt: this.admin.firestore.FieldValue.serverTimestamp()
    };
    await this.db.collection('specs').doc(specId).update(updateData);

    return {
      restoredVersionId: versionId,
      safetySnapshot,
      restoredKeys: keys
    };
  }

  /**
   * Change impact preview — does NOT mutate Firestore.
   * @param {{
   *   specId: string,
   *   userId: string,
   *   sectionKey: string,
   *   requirementId?: string,
   *   instruction: string,
   *   currentSpec?: object,
   *   proposedChange?: object|null,
   *   contextRequirements?: Array|null,
   *   requireExistingRequirement?: boolean
   * }} opts
   */
  async impactPreview({
    specId,
    userId,
    sectionKey,
    requirementId,
    instruction,
    currentSpec,
    proposedChange = null,
    contextRequirements = null,
    requireExistingRequirement = false
  }) {
    this._validateSectionKey(sectionKey);
    this._validateInstruction(instruction);

    const { data: owned } = await this.verifySpecOwnership(specId, userId);
    const specData =
      currentSpec && typeof currentSpec === 'object' ? { ...owned, ...currentSpec } : owned;

    const sectionContent = getSectionContent(specData, sectionKey);
    let requirement = requirementId ? findRequirement(specData, requirementId) : null;

    // UI Living Requirements may only exist client-side — allow proposedChange / context as fallback.
    if (requirementId && !requirement) {
      if (requireExistingRequirement && !proposedChange && !contextRequirements) {
        const err = new Error(`requirementId not found: ${requirementId}`);
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }
      if (proposedChange && typeof proposedChange === 'object') {
        requirement = normalizeRequirement({
          id: requirementId,
          title: proposedChange.title || requirementId,
          description: proposedChange.description || proposedChange.content || ''
        });
      } else if (Array.isArray(contextRequirements)) {
        const fromCtx = contextRequirements.find(
          (r) => r && (r.id === requirementId || r.reqId === requirementId)
        );
        if (fromCtx) requirement = normalizeRequirement(fromCtx);
      }
    }

    const relatedFromContext = Array.isArray(contextRequirements)
      ? contextRequirements.filter(Boolean).map(normalizeRequirement).slice(0, 30)
      : null;

    const input = JSON.stringify({
      sectionKey,
      requirementId: requirementId || null,
      requirement: requirement || null,
      proposedChange: proposedChange || null,
      instruction: instruction.trim(),
      currentSectionContent: truncateForContext(sectionContent, 12000),
      relatedRequirements:
        relatedFromContext || extractRequirements(specData).slice(0, 30),
      tasks: extractTasks(specData).slice(0, 30),
      architectureSummary: truncateForContext(specData.architecture, 3000)
    });

    const parsed = await this.createStructuredJson({
      schemaName: 'impact_preview',
      schema: IMPACT_PREVIEW_SCHEMA,
      instructions:
        'You preview the impact of a targeted specification edit. Return structured JSON only. Do not invent unrelated sections. proposedContent must be the full replacement for the section (or the single requirement when requirementId is set). affectedSections uses section keys like overview, technical, architecture. warnings list risks or missing info.',
      input
    });

    return {
      summary: String(parsed.summary || '').trim(),
      proposedContent:
        parsed.proposedContent != null ? parsed.proposedContent : '',
      affectedSections: Array.isArray(parsed.affectedSections)
        ? parsed.affectedSections.map(String).filter((s) => isSectionKey(s) || SECTION_KEYS.includes(s))
        : [],
      affectedTasks: Array.isArray(parsed.affectedTasks)
        ? parsed.affectedTasks
            .filter((t) => t && typeof t === 'object')
            .map((t) => ({
              title: String(t.title || ''),
              reason: String(t.reason || '')
            }))
        : [],
      warnings: Array.isArray(parsed.warnings) ? parsed.warnings.map(String) : []
    };
  }

  /**
   * Apply a targeted section/requirement refinement with automatic version snapshot.
   * When dryRun/applyMode==='preview', generates refined content without Firestore writes.
   * @param {{
   *   specId: string,
   *   userId: string,
   *   sectionKey: string,
   *   requirementId?: string,
   *   instruction?: string,
   *   proposedContent?: *,
   *   label?: string,
   *   current?: object|null,
   *   applyMode?: 'preview'|'apply',
   *   dryRun?: boolean
   * }} opts
   */
  async refineSection({
    specId,
    userId,
    sectionKey,
    requirementId,
    instruction,
    proposedContent,
    label,
    current = null,
    applyMode = 'apply',
    dryRun = false
  }) {
    this._validateSectionKey(sectionKey);
    const previewOnly = dryRun === true || applyMode === 'preview';
    const hasProposed = proposedContent !== undefined && proposedContent !== null;
    const hasInstruction = typeof instruction === 'string' && instruction.trim();
    if (!hasProposed && !hasInstruction) {
      const err = new Error('Either proposedContent or instruction is required');
      err.statusCode = 400;
      err.code = 'MISSING_REQUIRED_FIELD';
      throw err;
    }
    if (hasInstruction) this._validateInstruction(instruction);

    const { data: owned } = await this.verifySpecOwnership(specId, userId);
    const specData = owned;
    let contentToApply = hasProposed ? proposedContent : null;
    let summary = null;

    if (!hasProposed) {
      const sectionContent =
        current && (current.content != null || current.description != null || current.title != null)
          ? current
          : getSectionContent(specData, sectionKey);
      let requirement = requirementId ? findRequirement(specData, requirementId) : null;
      if (requirementId && !requirement && current) {
        requirement = normalizeRequirement({
          id: requirementId,
          title: current.title || requirementId,
          description: current.description || current.content || ''
        });
      } else if (requirementId && !requirement && !previewOnly) {
        // Applying a missing requirement id on apply mode without current → error
        const err = new Error(`requirementId not found: ${requirementId}`);
        err.statusCode = 400;
        err.code = 'VALIDATION_ERROR';
        throw err;
      }

      const parsed = await this.createStructuredJson({
        schemaName: 'refine_section',
        schema: REFINE_SECTION_SCHEMA,
        instructions:
          'You refine ONLY the specified section or requirement of a product specification. Return the full replacement content in proposedContent (string or object matching the section shape). Prefer returning an object with title, description, acceptanceCriteria, content, status, priority when refining a requirement. Do not regenerate unrelated sections.',
        input: JSON.stringify({
          sectionKey,
          requirementId: requirementId || null,
          requirement: requirement || null,
          current: current || null,
          instruction: instruction.trim(),
          currentSectionContent: truncateForContext(sectionContent, 12000)
        })
      });
      contentToApply = parsed.proposedContent;
      summary = String(parsed.summary || '').trim() || null;
    }

    if (previewOnly) {
      return {
        success: true,
        sectionKey,
        requirementId: requirementId || null,
        version: null,
        summary,
        appliedContent: contentToApply,
        applied: false
      };
    }

    const previousPayload = await this._buildPreviousPayloadForSection(
      specData,
      sectionKey,
      requirementId
    );

    const snapshot = await this.createVersionSnapshot(specId, {
      actor: userId,
      label: label || `refine:${sectionKey}`,
      sectionKey,
      previousPayload
    });

    const updateData = this._buildSectionUpdate(specData, sectionKey, requirementId, contentToApply);
    updateData.updatedAt = this.admin.firestore.FieldValue.serverTimestamp();
    await this.db.collection('specs').doc(specId).update(updateData);

    return {
      success: true,
      sectionKey,
      requirementId: requirementId || null,
      version: snapshot,
      summary,
      appliedContent: contentToApply,
      applied: true
    };
  }

  /**
   * Apply a chat suggestedAction with automatic version snapshot.
   * @param {{ specId: string, userId: string, action: object }} opts
   */
  async applyChatAction({ specId, userId, action }) {
    if (!action || typeof action !== 'object') {
      const err = new Error('action is required');
      err.statusCode = 400;
      err.code = 'MISSING_REQUIRED_FIELD';
      throw err;
    }
    const type = action.type;
    if (!SUGGESTED_ACTION_TYPES.includes(type)) {
      const err = new Error(
        `action.type must be one of: ${SUGGESTED_ACTION_TYPES.join(', ')}`
      );
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    const { data: specData } = await this.verifySpecOwnership(specId, userId);
    const payload = action.payload && typeof action.payload === 'object' ? action.payload : {};

    if (type === 'update_section') {
      const sectionKey = payload.sectionKey || action.sectionKey;
      this._validateSectionKey(sectionKey);
      if (payload.content === undefined && payload.proposedContent === undefined) {
        const err = new Error('payload.content is required for update_section');
        err.statusCode = 400;
        err.code = 'MISSING_REQUIRED_FIELD';
        throw err;
      }
      const content = payload.content !== undefined ? payload.content : payload.proposedContent;
      return this.refineSection({
        specId,
        userId,
        sectionKey,
        proposedContent: content,
        label: action.title || `chat:${type}:${sectionKey}`
      });
    }

    if (type === 'add_requirement') {
      const title = String(payload.title || action.title || '').trim();
      if (!title) {
        const err = new Error('payload.title is required for add_requirement');
        err.statusCode = 400;
        err.code = 'MISSING_REQUIRED_FIELD';
        throw err;
      }
      const requirements = Array.isArray(specData.requirements)
        ? [...specData.requirements]
        : extractRequirements(specData);
      const previousPayload = { requirements: specData.requirements != null ? specData.requirements : [] };
      const snapshot = await this.createVersionSnapshot(specId, {
        actor: userId,
        label: action.title || 'chat:add_requirement',
        sectionKey: isSectionKey(payload.sectionKey) ? payload.sectionKey : 'overview',
        previousPayload
      });
      const req = normalizeRequirement({
        id: payload.id || newRequirementId(),
        title,
        description: payload.description || action.summary || '',
        epic: payload.epic || null
      });
      requirements.push(req);
      await this.db.collection('specs').doc(specId).update({
        requirements,
        updatedAt: this.admin.firestore.FieldValue.serverTimestamp()
      });
      return { success: true, type, requirement: req, version: snapshot };
    }

    if (type === 'add_task') {
      const title = String(payload.title || action.title || '').trim();
      if (!title) {
        const err = new Error('payload.title is required for add_task');
        err.statusCode = 400;
        err.code = 'MISSING_REQUIRED_FIELD';
        throw err;
      }
      const tasks = Array.isArray(specData.tasks) ? [...specData.tasks] : [];
      const previousPayload = { tasks: specData.tasks != null ? specData.tasks : [] };
      const snapshot = await this.createVersionSnapshot(specId, {
        actor: userId,
        label: action.title || 'chat:add_task',
        sectionKey: null,
        previousPayload
      });
      const task = {
        id: String(payload.id || newTaskId()),
        title,
        status: String(payload.status || 'todo'),
        reason: payload.reason != null ? String(payload.reason) : action.summary || undefined,
        createdAt: new Date().toISOString()
      };
      tasks.push(task);
      await this.db.collection('specs').doc(specId).update({
        tasks,
        updatedAt: this.admin.firestore.FieldValue.serverTimestamp()
      });
      return { success: true, type, task, version: snapshot };
    }

    const err = new Error(`Unsupported action type: ${type}`);
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  _validateSectionKey(sectionKey) {
    if (!isSectionKey(sectionKey)) {
      const err = new Error(
        `sectionKey must be one of: ${SECTION_KEYS.join(', ')}`
      );
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  _validateInstruction(instruction) {
    if (typeof instruction !== 'string' || !instruction.trim()) {
      const err = new Error('instruction is required');
      err.statusCode = 400;
      err.code = 'MISSING_REQUIRED_FIELD';
      throw err;
    }
    if (instruction.length > MAX_INSTRUCTION_CHARS) {
      const err = new Error(`instruction is too long (max ${MAX_INSTRUCTION_CHARS} chars)`);
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }
  }

  async _buildPreviousPayloadForSection(specData, sectionKey, requirementId) {
    if (requirementId && Array.isArray(specData.requirements)) {
      return {
        requirements: specData.requirements,
        [sectionKey]: specData[sectionKey] != null ? specData[sectionKey] : null
      };
    }
    return {
      [sectionKey]: specData[sectionKey] != null ? specData[sectionKey] : null
    };
  }

  _buildSectionUpdate(specData, sectionKey, requirementId, contentToApply) {
    if (!requirementId) {
      return { [sectionKey]: contentToApply };
    }

    // Prefer updating the top-level requirements array when present.
    if (Array.isArray(specData.requirements)) {
      let found = false;
      const requirements = specData.requirements.map((r) => {
        if (!r || r.id !== requirementId) return r;
        found = true;
        if (contentToApply && typeof contentToApply === 'object') {
          return { ...r, ...contentToApply, id: requirementId };
        }
        return {
          ...r,
          description: String(contentToApply),
          id: requirementId
        };
      });
      if (!found) {
        // Living Requirements may originate client-side — append on apply.
        requirements.push(
          normalizeRequirement(
            contentToApply && typeof contentToApply === 'object'
              ? { ...contentToApply, id: requirementId }
              : { id: requirementId, title: requirementId, description: String(contentToApply || '') }
          )
        );
      }
      return { requirements };
    }

    // Fall back to replacing the whole section with proposed content.
    return { [sectionKey]: contentToApply };
  }
}

function createLivingAiRefinementService(deps) {
  return new LivingAiRefinementService(deps);
}

module.exports = {
  LivingAiRefinementService,
  createLivingAiRefinementService,
  SECTION_KEYS,
  SUGGESTED_ACTION_TYPES,
  IMPACT_PREVIEW_SCHEMA,
  REFINE_SECTION_SCHEMA,
  CHAT_ACTIONS_SCHEMA,
  isSectionKey,
  parseJsonLoose,
  extractRequirements,
  extractTasks,
  buildWorkspaceContext,
  buildProjectAwareInstructions,
  parseChatResponseWithActions,
  normalizeSuggestedActions,
  getSectionContent,
  findRequirement,
  normalizeImpactPreviewRequest,
  normalizeRefineSectionRequest,
  buildUiImpactPreviewAlias,
  buildUiRefinedAlias,
  resolveAuxModel,
  resolveChatModel
};
