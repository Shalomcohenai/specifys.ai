'use strict';

/**
 * Persist the Spec a visitor already saw. No AI call.
 * Server owns user id, document id, timestamps, plan, and status.
 */

const crypto = require('crypto');
const { validateSpecV2 } = require('./schema');
const { sanitizeSpecForOutput } = require('./english-language');

const SAVE_PREVIEW_MAX_BYTES = 512 * 1024;
const PREVIEW_ID_RE = /^[A-Za-z0-9_-]{8,80}$/;

const SPEC_TOP_LEVEL_FIELDS = Object.freeze([
  'schemaVersion',
  'version',
  'title',
  'createdAt',
  'updatedAt',
  'defaultView',
  'overview',
  'brief',
  'requirements',
  'screens',
  'architecture',
  'apiContract',
  'tasks',
  'goToMarket',
  'gtm',
  'apis',
  'dataModels',
  'integrations',
  'checklistState',
  'completedChecklistIds',
  'metadata'
]);

function createHttpError(message, statusCode, code, details) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  err.errorCode = code;
  if (details !== undefined) err.details = details;
  return err;
}

function newPreviewId() {
  return crypto.randomUUID();
}

function previewSaveDocId(userId, previewId) {
  return crypto.createHash('sha256').update(`${userId}:${previewId}`).digest('hex');
}

function bodyByteLength(body) {
  try {
    return Buffer.byteLength(JSON.stringify(body == null ? {} : body), 'utf8');
  } catch (_err) {
    return SAVE_PREVIEW_MAX_BYTES + 1;
  }
}

function assertBodySize(req) {
  const declared = Number(req.headers?.['content-length']);
  if (Number.isFinite(declared) && declared > SAVE_PREVIEW_MAX_BYTES) {
    throw createHttpError('Preview is too large to save.', 413, 'PAYLOAD_TOO_LARGE');
  }
  if (bodyByteLength(req.body) > SAVE_PREVIEW_MAX_BYTES) {
    throw createHttpError('Preview is too large to save.', 413, 'PAYLOAD_TOO_LARGE');
  }
}

function asStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === 'string');
}

/**
 * Validation copy only. The stored Spec keeps the preview the visitor saw.
 * Wizard output uses object wireframe.states and omits userStory / linkedReqIds.
 */
function specForSchemaValidation(spec) {
  const copy = structuredClone(spec);
  if (!copy.schemaVersion) copy.schemaVersion = '2.0';
  if (typeof copy.version !== 'number') copy.version = 1;
  if (!copy.brief || typeof copy.brief !== 'object') copy.brief = {};
  for (const key of ['vision', 'targetUsers', 'problem', 'coreValue']) {
    if (typeof copy.brief[key] !== 'string') copy.brief[key] = '';
  }
  for (const key of ['successMetrics', 'constraints']) {
    if (!Array.isArray(copy.brief[key])) copy.brief[key] = [];
  }
  if (Array.isArray(copy.requirements)) {
    copy.requirements = copy.requirements.map((req) => {
      if (!req || typeof req !== 'object') return req;
      return {
        ...req,
        userStory: typeof req.userStory === 'string' ? req.userStory : String(req.description || req.title || ''),
        acceptanceCriteria: Array.isArray(req.acceptanceCriteria) ? req.acceptanceCriteria : [],
        status: req.status || 'approved',
        linkedScreenIds: asStringArray(req.linkedScreenIds || req.screenIds),
        linkedApiIds: asStringArray(req.linkedApiIds || req.apiIds),
        linkedTaskIds: asStringArray(req.linkedTaskIds || req.taskIds)
      };
    });
  }
  if (Array.isArray(copy.screens)) {
    copy.screens = copy.screens.map((screen) => {
      if (!screen || typeof screen !== 'object') return screen;
      const wireframe =
        screen.wireframe && typeof screen.wireframe === 'object'
          ? {
              ...screen.wireframe,
              layout: typeof screen.wireframe.layout === 'string' ? screen.wireframe.layout : 'stack',
              components: Array.isArray(screen.wireframe.components) ? screen.wireframe.components : [],
              states: Array.isArray(screen.wireframe.states) ? screen.wireframe.states : []
            }
          : { layout: 'stack', components: [], states: [] };
      return {
        ...screen,
        route: typeof screen.route === 'string' ? screen.route : '/',
        purpose: typeof screen.purpose === 'string' ? screen.purpose : '',
        userFlowNextIds: asStringArray(screen.userFlowNextIds),
        linkedReqIds: asStringArray(screen.linkedReqIds || screen.requirementIds),
        wireframe
      };
    });
  }
  if (!copy.architecture || typeof copy.architecture !== 'object') {
    copy.architecture = { nodes: [], edges: [], dataModels: [] };
  } else {
    copy.architecture = {
      ...copy.architecture,
      nodes: Array.isArray(copy.architecture.nodes) ? copy.architecture.nodes : [],
      edges: Array.isArray(copy.architecture.edges) ? copy.architecture.edges : [],
      dataModels: Array.isArray(copy.architecture.dataModels)
        ? copy.architecture.dataModels
        : Array.isArray(copy.dataModels)
          ? copy.dataModels
          : []
    };
  }
  if (!copy.apiContract || typeof copy.apiContract !== 'object') {
    copy.apiContract = {
      endpoints: Array.isArray(copy.apis) ? copy.apis : []
    };
  }
  if (Array.isArray(copy.apiContract.endpoints)) {
    copy.apiContract = {
      ...copy.apiContract,
      endpoints: copy.apiContract.endpoints.map((ep) =>
        ep && typeof ep === 'object'
          ? { ...ep, linkedReqIds: asStringArray(ep.linkedReqIds) }
          : ep
      )
    };
  }
  if (Array.isArray(copy.tasks)) {
    copy.tasks = copy.tasks.map((task) => {
      if (!task || typeof task !== 'object') return task;
      return {
        ...task,
        description: typeof task.description === 'string' ? task.description : '',
        status: task.status || 'todo',
        linkedReqIds: asStringArray(task.linkedReqIds || task.requirementIds),
        linkedScreenIds: asStringArray(task.linkedScreenIds || task.screenIds),
        linkedApiIds: asStringArray(task.linkedApiIds || task.apiIds)
      };
    });
  }
  return copy;
}

function pickPreviewSpec(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw createHttpError('Preview Spec is missing.', 400, 'VALIDATION_ERROR');
  }
  const picked = {};
  for (const key of SPEC_TOP_LEVEL_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(raw, key)) picked[key] = raw[key];
  }
  if (!picked.title && typeof raw.name === 'string') picked.title = raw.name;
  return picked;
}

function preparePreviewSpec(raw, nowIso) {
  const picked = pickPreviewSpec(raw);
  const safe = sanitizeSpecForOutput(picked);
  const stamped = {
    ...safe,
    schemaVersion: '2.0',
    version: 1,
    createdAt: nowIso,
    updatedAt: nowIso
  };
  delete stamped.userId;
  delete stamped.ownerId;
  delete stamped.owner;
  delete stamped.plan;
  delete stamped.status;
  delete stamped.id;

  const validation = validateSpecV2(specForSchemaValidation(stamped));
  if (!validation.valid) {
    throw createHttpError('Preview Spec is invalid.', 400, 'VALIDATION_ERROR', {
      errors: validation.errors.slice(0, 12)
    });
  }
  return stamped;
}

function readPreviewId(body) {
  const previewId = String(body?.previewId || body?.specV2?.previewId || body?.specV2?.metadata?.previewId || '').trim();
  if (!PREVIEW_ID_RE.test(previewId)) {
    throw createHttpError('Preview id is missing.', 400, 'VALIDATION_ERROR');
  }
  return previewId;
}

const claimLocks = new Map();

async function withClaimLock(key, fn) {
  const previous = claimLocks.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  claimLocks.set(
    key,
    previous.then(() => current)
  );
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (claimLocks.get(key) === current) claimLocks.delete(key);
  }
}

async function readPreviewSave(db, userId, previewId) {
  if (!db) return null;
  const snap = await db.collection('previewSaves').doc(previewSaveDocId(userId, previewId)).get();
  if (!snap.exists) return null;
  const data = snap.data() || {};
  if (data.userId !== userId || data.previewId !== previewId) return null;
  return data;
}

async function writePreviewSave(db, userId, previewId, specId, nowIso) {
  await db.collection('previewSaves').doc(previewSaveDocId(userId, previewId)).set({
    userId,
    previewId,
    specId,
    status: 'saved',
    createdAt: nowIso,
    updatedAt: nowIso
  });
}

/**
 * Undo a save that could not spend a credit (race between two previews).
 * Must run inside the preview claim lock before the 402 response.
 * Deletes the preview claim, the Spec parent, and nested Spec 2.0 docs
 * (Firestore does not cascade subcollections).
 */
async function deletePreviewSaveAndSpec(db, userId, previewId, specId) {
  if (!db) return;
  const saveRef = db.collection('previewSaves').doc(previewSaveDocId(userId, previewId));
  if (typeof saveRef.delete === 'function') {
    await saveRef.delete();
  }
  if (!specId) return;
  const specRef = db.collection('specs').doc(specId);
  const nested = [
    specRef.collection('specV2').doc('current'),
    specRef.collection('workspace').doc('state')
  ];
  for (const ref of nested) {
    if (ref && typeof ref.delete === 'function') {
      await ref.delete();
    }
  }
  if (typeof specRef.delete === 'function') {
    await specRef.delete();
  }
}

module.exports = {
  SAVE_PREVIEW_MAX_BYTES,
  SPEC_TOP_LEVEL_FIELDS,
  newPreviewId,
  previewSaveDocId,
  assertBodySize,
  preparePreviewSpec,
  readPreviewId,
  specForSchemaValidation,
  withClaimLock,
  readPreviewSave,
  writePreviewSave,
  deletePreviewSaveAndSpec,
  createHttpError
};
