/**
 * Run: node --test backend/server/control-plane-ai/responses-client.test.js
 */

'use strict';

const { describe, test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const {
  extractResponseText,
  parseJsonLoose,
  isOffline,
  createStructuredJson,
  RESPONSES_URL,
  resolveAuxModel
} = require('./responses-client');

describe('responses-client helpers', () => {
  test('extractResponseText prefers output_text', () => {
    assert.equal(extractResponseText({ output_text: ' hello ' }), 'hello');
  });

  test('extractResponseText reads message content blocks', () => {
    assert.equal(
      extractResponseText({
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: 'block-a' }, { text: 'block-b' }]
          }
        ]
      }),
      'block-a\nblock-b'
    );
  });

  test('extractResponseText handles empty/invalid', () => {
    assert.equal(extractResponseText(null), '');
    assert.equal(extractResponseText({}), '');
  });

  test('parseJsonLoose handles fenced JSON and prose wrappers', () => {
    assert.deepEqual(parseJsonLoose('```json\n{"a":1}\n```'), { a: 1 });
    assert.deepEqual(parseJsonLoose('Here you go: {"a":2} thanks'), { a: 2 });
    assert.equal(parseJsonLoose('not json'), null);
  });

  test('resolveAuxModel defaults to gpt-5-mini', () => {
    assert.equal(resolveAuxModel(), 'gpt-5-mini');
  });
});

describe('responses-client isOffline / createStructuredJson', () => {
  const prevOffline = process.env.CONTROL_PLANE_AI_OFFLINE;
  const prevDisabled = process.env.OPENAI_DISABLED;

  afterEach(() => {
    if (prevOffline === undefined) delete process.env.CONTROL_PLANE_AI_OFFLINE;
    else process.env.CONTROL_PLANE_AI_OFFLINE = prevOffline;
    if (prevDisabled === undefined) delete process.env.OPENAI_DISABLED;
    else process.env.OPENAI_DISABLED = prevDisabled;
  });

  test('isOffline respects opts and env', () => {
    assert.equal(isOffline({ offline: true }), true);
    assert.equal(isOffline({ disableOpenAI: true }), true);
    process.env.CONTROL_PLANE_AI_OFFLINE = '1';
    assert.equal(isOffline({}), true);
    delete process.env.CONTROL_PLANE_AI_OFFLINE;
    process.env.OPENAI_DISABLED = '1';
    assert.equal(isOffline({}), true);
    delete process.env.OPENAI_DISABLED;
    assert.equal(isOffline({}), false);
  });

  test('createStructuredJson throws OPENAI_OFFLINE when offline', async () => {
    await assert.rejects(
      () => createStructuredJson({ offline: true, schema: {}, schemaName: 'x', input: '{}' }),
      (err) => err.code === 'OPENAI_OFFLINE'
    );
  });

  test('createStructuredJson uses injectable createJsonResponse client', async () => {
    let seen = null;
    const client = {
      async createJsonResponse(opts) {
        seen = opts;
        return { ok: true };
      }
    };
    const result = await createStructuredJson({
      client,
      instructions: 'return json',
      input: '{"hello":true}',
      schema: { type: 'object' },
      schemaName: 'test_schema'
    });
    assert.deepEqual(result, { ok: true });
    assert.equal(seen.schemaName, 'test_schema');
    assert.equal(seen.model, 'gpt-5-mini');
    assert.ok(!String(seen.model).includes('gpt-4o-mini'));
  });

  test('createStructuredJson uses client.responses.create path', async () => {
    const client = {
      responses: {
        async create(body) {
          assert.equal(body.model, 'gpt-5-mini');
          assert.equal(body.text.format.type, 'json_schema');
          assert.equal(body.store, false);
          return { output_text: JSON.stringify({ value: 42 }) };
        }
      }
    };
    const result = await createStructuredJson({
      client,
      instructions: 'x',
      input: 'y',
      schema: { type: 'object' },
      schemaName: 'n'
    });
    assert.deepEqual(result, { value: 42 });
  });

  test('createStructuredJson fetch path hits /v1/responses not Assistants', async () => {
    let calledUrl = '';
    const result = await createStructuredJson({
      apiKey: 'test-key',
      instructions: 'x',
      input: 'y',
      schema: { type: 'object', properties: { a: { type: 'string' } } },
      schemaName: 'fetch_schema',
      fetchFn: async (url, options) => {
        calledUrl = url;
        assert.equal(url, RESPONSES_URL);
        assert.ok(!url.includes('/assistants'));
        const body = JSON.parse(options.body);
        assert.equal(body.model, 'gpt-5-mini');
        assert.equal(body.text.format.type, 'json_schema');
        assert.equal(body.text.format.name, 'fetch_schema');
        return {
          ok: true,
          async json() {
            return { output_text: '{"a":"ok"}' };
          }
        };
      }
    });
    assert.equal(calledUrl, RESPONSES_URL);
    assert.deepEqual(result, { a: 'ok' });
  });

  test('createStructuredJson rejects invalid JSON payload from responses.create', async () => {
    const client = {
      responses: {
        async create() {
          return { output_text: 'definitely not json' };
        }
      }
    };
    await assert.rejects(
      () =>
        createStructuredJson({
          client,
          instructions: 'x',
          input: 'y',
          schema: {},
          schemaName: 'n'
        }),
      (err) => err.code === 'INVALID_JSON_PAYLOAD'
    );
  });
});
