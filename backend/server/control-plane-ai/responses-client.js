/**
 * Shared OpenAI Responses API JSON helper for control-plane-ai modules.
 *
 * Uses gpt-5-mini via openai-model-config (resolveAuxModel). Injectable
 * client / fetch / offline flag so detectors can fall back deterministically
 * without touching legacy services.
 */

'use strict';

const { resolveAuxModel } = require('../openai-model-config');

const RESPONSES_URL = 'https://api.openai.com/v1/responses';

/**
 * Extract plain text from a Responses API payload.
 * @param {object} response
 * @returns {string}
 */
function extractResponseText(response) {
  if (!response || typeof response !== 'object') return '';
  if (typeof response.output_text === 'string' && response.output_text.trim()) {
    return response.output_text.trim();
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
 * Parse JSON from model text, tolerating fenced blocks and leading/trailing prose.
 * @param {string} text
 * @returns {object|null}
 */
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

/**
 * Whether OpenAI should be skipped (offline / disabled / mocked).
 * @param {object} [opts]
 * @returns {boolean}
 */
function isOffline(opts = {}) {
  if (opts.offline === true) return true;
  if (opts.disableOpenAI === true) return true;
  if (process.env.CONTROL_PLANE_AI_OFFLINE === '1') return true;
  if (process.env.OPENAI_DISABLED === '1') return true;
  return false;
}

/**
 * Call OpenAI Responses API with structured JSON output.
 * Prefer an injectable `client.createJsonResponse` when provided.
 *
 * @param {{
 *   instructions: string,
 *   input: string|object|Array,
 *   schema: object,
 *   schemaName: string,
 *   model?: string,
 *   client?: { createJsonResponse?: Function, responses?: { create?: Function } },
 *   fetchFn?: Function,
 *   apiKey?: string,
 *   offline?: boolean,
 *   disableOpenAI?: boolean,
 *   strict?: boolean
 * }} opts
 * @returns {Promise<object>} Parsed JSON object
 */
async function createStructuredJson(opts = {}) {
  if (isOffline(opts)) {
    const err = new Error('OpenAI Responses API offline / disabled');
    err.code = 'OPENAI_OFFLINE';
    throw err;
  }

  const model = resolveAuxModel(opts.model);
  const schemaName = opts.schemaName || 'structured_output';
  const instructions =
    opts.instructions || 'Return valid JSON matching the requested schema.';
  const input =
    typeof opts.input === 'string'
      ? [{ role: 'user', content: opts.input }]
      : Array.isArray(opts.input)
        ? opts.input
        : [{ role: 'user', content: JSON.stringify(opts.input || {}) }];

  const client = opts.client || null;

  if (client && typeof client.createJsonResponse === 'function') {
    return client.createJsonResponse({
      instructions,
      input: typeof opts.input === 'string' ? opts.input : JSON.stringify(opts.input || {}),
      schema: opts.schema,
      schemaName,
      model,
      strict: opts.strict === true
    });
  }

  if (client && client.responses && typeof client.responses.create === 'function') {
    const data = await client.responses.create({
      model,
      instructions,
      input,
      text: {
        format: {
          type: 'json_schema',
          name: schemaName,
          strict: opts.strict === true,
          schema: opts.schema || { type: 'object', additionalProperties: true }
        }
      },
      store: false
    });
    const text = extractResponseText(data);
    const parsed = parseJsonLoose(text);
    if (!parsed) {
      const err = new Error('Failed to parse structured JSON from Responses API');
      err.code = 'INVALID_JSON_PAYLOAD';
      throw err;
    }
    return parsed;
  }

  const apiKey =
    opts.apiKey ||
    process.env.OPENAI_API_KEY ||
    process.env.OPENAI_KEY ||
    '';
  if (!apiKey) {
    const err = new Error('OpenAI not configured');
    err.code = 'OPENAI_NOT_CONFIGURED';
    throw err;
  }

  const fetchFn =
    opts.fetchFn ||
    (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
  if (!fetchFn) {
    const err = new Error('fetch is not available for OpenAI Responses API');
    err.code = 'FETCH_UNAVAILABLE';
    throw err;
  }

  const body = {
    model,
    instructions,
    input,
    text: {
      format: {
        type: 'json_schema',
        name: schemaName,
        strict: opts.strict === true,
        schema: opts.schema || { type: 'object', additionalProperties: true }
      }
    },
    store: false
  };

  const response = await fetchFn(RESPONSES_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = typeof response.text === 'function' ? await response.text() : '';
    const err = new Error(`Responses API failed: ${errorText}`);
    err.code = 'RESPONSES_API_ERROR';
    err.status = response.status;
    throw err;
  }

  const data = typeof response.json === 'function' ? await response.json() : response;
  const text = extractResponseText(data);
  const parsed = parseJsonLoose(text);
  if (!parsed) {
    const err = new Error('Failed to parse structured JSON from Responses API');
    err.code = 'INVALID_JSON_PAYLOAD';
    throw err;
  }
  return parsed;
}

module.exports = {
  RESPONSES_URL,
  extractResponseText,
  parseJsonLoose,
  isOffline,
  createStructuredJson,
  resolveAuxModel
};
