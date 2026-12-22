/**
 * Spec V2 AI — Responses API Structured Outputs helper.
 * Encapsulates model selection, client invocation, JSON parsing, and offline fallback.
 * CommonJS — matches backend/server conventions. No new dependencies.
 */

'use strict';

const {
  resolveSpecModel,
  resolveAuxModel,
  DEFAULT_SPEC_MODEL,
  DEFAULT_AUX_MODEL
} = require('../openai-model-config');

/** Lazy-load OpenAI SDK so unit tests can run with injectable mocks and no network. */
function loadOpenAI() {
  // eslint-disable-next-line global-require
  return require('openai');
}

/** Core Spec V2 generation model (Stage 1–3). */
const SPEC_V2_CORE_MODEL = 'gpt-5.6-luna';

/** Fast model for wireframes, GTM add-on, and refinement passes. */
const SPEC_V2_FAST_MODEL = 'gpt-5-mini';

/**
 * Resolve Spec V2 core model.
 * Prefer explicit override → OPENAI_SPEC_V2_CORE_MODEL → resolveSpecModel() → gpt-5.6-luna.
 * @param {string} [override]
 * @returns {string}
 */
function resolveSpecV2CoreModel(override) {
  const fromEnv =
    process.env.OPENAI_SPEC_V2_CORE_MODEL && String(process.env.OPENAI_SPEC_V2_CORE_MODEL).trim();
  const value =
    (override && String(override).trim()) ||
    fromEnv ||
    resolveSpecModel() ||
    DEFAULT_SPEC_MODEL ||
    SPEC_V2_CORE_MODEL;
  return value;
}

/**
 * Resolve Spec V2 fast / auxiliary model (wireframes, GTM, refinement).
 * @param {string} [override]
 * @returns {string}
 */
function resolveSpecV2FastModel(override) {
  return resolveAuxModel(override) || DEFAULT_AUX_MODEL || SPEC_V2_FAST_MODEL;
}

/**
 * Extract plain text from a Responses API payload.
 * @param {object} response
 * @returns {string}
 */
function extractResponseText(response) {
  if (!response || typeof response !== 'object') return '';
  if (typeof response.output_text === 'string' && response.output_text.trim()) {
    return response.output_text;
  }
  const parts = [];
  const output = Array.isArray(response.output) ? response.output : [];
  for (const item of output) {
    if (!item || item.type !== 'message') continue;
    const content = Array.isArray(item.content) ? item.content : [];
    for (const block of content) {
      if (!block) continue;
      if (block.type === 'output_text' && typeof block.text === 'string') {
        parts.push(block.text);
      } else if (typeof block.text === 'string') {
        parts.push(block.text);
      }
    }
  }
  return parts.join('\n').trim();
}

/**
 * Parse JSON from a Responses payload or raw string, with loose brace slicing fallback.
 * @param {object|string} responseOrText
 * @returns {object|null}
 */
function parseJsonLoose(responseOrText) {
  let text = '';
  if (typeof responseOrText === 'string') {
    text = responseOrText;
  } else if (responseOrText && typeof responseOrText === 'object') {
    if (responseOrText.parsed && typeof responseOrText.parsed === 'object') {
      return responseOrText.parsed;
    }
    text = extractResponseText(responseOrText);
  }
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch (_) {
        return null;
      }
    }
    return null;
  }
}

/**
 * Whether we should run in offline / heuristic mode.
 * @param {{ offline?: boolean, client?: object, responsesCreate?: Function }} opts
 * @returns {boolean}
 */
function shouldUseOffline(opts = {}) {
  if (opts.offline === true) return true;
  if (typeof opts.responsesCreate === 'function') return false;
  if (opts.client && typeof opts.client.responses?.create === 'function') return false;
  const key = process.env.OPENAI_API_KEY && String(process.env.OPENAI_API_KEY).trim();
  if (!key) return true;
  return false;
}

/**
 * Build or reuse an OpenAI SDK client.
 * @param {object} [client]
 * @returns {object|null}
 */
function resolveClient(client) {
  if (client && typeof client.responses?.create === 'function') return client;
  const key = process.env.OPENAI_API_KEY && String(process.env.OPENAI_API_KEY).trim();
  if (!key) return null;
  try {
    const OpenAI = loadOpenAI();
    return new OpenAI({ apiKey: key });
  } catch (_) {
    return null;
  }
}

/**
 * Invoke OpenAI Responses API with Structured Outputs (json_schema, strict).
 * Supports injectable `client` / `responsesCreate` for unit tests, and
 * automatic deterministic heuristic fallback when offline or no API key.
 *
 * @param {object} opts
 * @param {string} opts.model
 * @param {string} [opts.instructions]
 * @param {string|Array|object} opts.input
 * @param {object} opts.schema - JSON Schema object
 * @param {string} [opts.schemaName]
 * @param {boolean} [opts.strict=true]
 * @param {object} [opts.client]
 * @param {Function} [opts.responsesCreate] - mock: async (body) => response
 * @param {boolean} [opts.offline]
 * @param {AbortSignal} [opts.signal]
 * @param {Function} [opts.fallback] - () => object; required for offline/error path
 * @param {number} [opts.maxRetries=1]
 * @returns {Promise<{ data: object, mode: 'ai'|'fallback', source: 'openai'|'heuristic', model: string }>}
 */
async function createStructuredResponse(opts = {}) {
  const model = opts.model || resolveSpecV2CoreModel();
  const schemaName = opts.schemaName || 'structured_output';
  const strict = opts.strict !== false;
  const input =
    typeof opts.input === 'string'
      ? [{ role: 'user', content: opts.input }]
      : Array.isArray(opts.input)
        ? opts.input
        : [{ role: 'user', content: JSON.stringify(opts.input || {}) }];

  const body = {
    model,
    instructions: opts.instructions || 'Return valid JSON matching the requested schema.',
    input,
    text: {
      format: {
        type: 'json_schema',
        name: schemaName,
        strict,
        schema: opts.schema || { type: 'object', additionalProperties: true }
      }
    },
    store: false
  };

  if (opts.signal) {
    body.signal = opts.signal;
  }

  const runFallback = (reason) => {
    if (typeof opts.fallback !== 'function') {
      throw new Error(
        `Spec V2 AI fallback required but not provided (${reason || 'offline'})`
      );
    }
    const data = opts.fallback();
    return {
      data,
      mode: 'fallback',
      source: 'heuristic',
      model,
      reason: reason || 'offline'
    };
  };

  if (shouldUseOffline(opts)) {
    return runFallback('offline');
  }

  const invoke = async () => {
    if (typeof opts.responsesCreate === 'function') {
      return opts.responsesCreate(body);
    }
    const client = resolveClient(opts.client);
    if (!client) {
      return null;
    }
    const createOpts = { ...body };
    // SDK accepts AbortSignal via options in some versions; pass through when present.
    if (opts.signal && typeof client.responses.create === 'function') {
      return client.responses.create(createOpts, { signal: opts.signal });
    }
    return client.responses.create(createOpts);
  };

  const maxRetries = Number.isFinite(opts.maxRetries) ? Math.max(0, opts.maxRetries) : 1;
  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await invoke();
      if (!response) {
        return runFallback('no_client');
      }
      const parsed = parseJsonLoose(response);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Failed to parse JSON from Responses API');
      }
      return {
        data: parsed,
        mode: 'ai',
        source: 'openai',
        model
      };
    } catch (err) {
      lastError = err;
      if (opts.signal && opts.signal.aborted) {
        throw err;
      }
      if (attempt >= maxRetries) break;
    }
  }

  return runFallback(lastError ? lastError.message || 'request_failed' : 'request_failed');
}

module.exports = {
  SPEC_V2_CORE_MODEL,
  SPEC_V2_FAST_MODEL,
  resolveSpecV2CoreModel,
  resolveSpecV2FastModel,
  extractResponseText,
  parseJsonLoose,
  shouldUseOffline,
  resolveClient,
  createStructuredResponse
};
