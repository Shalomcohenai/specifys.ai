'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
  createStructuredResponse,
  resolveSpecV2CoreModel,
  resolveSpecV2FastModel,
  extractResponseText,
  parseJsonLoose,
  shouldUseOffline,
  SPEC_V2_CORE_MODEL,
  SPEC_V2_FAST_MODEL
} = require('./responses-client');

describe('responses-client model resolution', () => {
  test('defaults core model to gpt-5.6-luna', () => {
    const prev = process.env.OPENAI_SPEC_V2_CORE_MODEL;
    const prevGen = process.env.OPENAI_SPEC_GENERATION_MODEL;
    delete process.env.OPENAI_SPEC_V2_CORE_MODEL;
    delete process.env.OPENAI_SPEC_GENERATION_MODEL;
    try {
      assert.equal(resolveSpecV2CoreModel(), SPEC_V2_CORE_MODEL);
      assert.equal(SPEC_V2_CORE_MODEL, 'gpt-5.6-luna');
    } finally {
      if (prev !== undefined) process.env.OPENAI_SPEC_V2_CORE_MODEL = prev;
      if (prevGen !== undefined) process.env.OPENAI_SPEC_GENERATION_MODEL = prevGen;
    }
  });

  test('OPENAI_SPEC_V2_CORE_MODEL overrides core model', () => {
    const prev = process.env.OPENAI_SPEC_V2_CORE_MODEL;
    process.env.OPENAI_SPEC_V2_CORE_MODEL = 'gpt-custom-core';
    try {
      assert.equal(resolveSpecV2CoreModel(), 'gpt-custom-core');
    } finally {
      if (prev === undefined) delete process.env.OPENAI_SPEC_V2_CORE_MODEL;
      else process.env.OPENAI_SPEC_V2_CORE_MODEL = prev;
    }
  });

  test('fast model resolves to gpt-5-mini via aux helper', () => {
    const prev = process.env.OPENAI_AUX_MODEL;
    delete process.env.OPENAI_AUX_MODEL;
    try {
      assert.equal(resolveSpecV2FastModel(), SPEC_V2_FAST_MODEL);
      assert.equal(SPEC_V2_FAST_MODEL, 'gpt-5-mini');
    } finally {
      if (prev !== undefined) process.env.OPENAI_AUX_MODEL = prev;
    }
  });
});

describe('responses-client parsing helpers', () => {
  test('extractResponseText reads output_text and message blocks', () => {
    assert.equal(extractResponseText({ output_text: 'hi' }), 'hi');
    assert.equal(
      extractResponseText({
        output: [{ type: 'message', content: [{ type: 'output_text', text: 'block' }] }]
      }),
      'block'
    );
  });

  test('parseJsonLoose handles raw objects and sliced JSON', () => {
    assert.deepEqual(parseJsonLoose({ parsed: { a: 1 } }), { a: 1 });
    assert.deepEqual(parseJsonLoose({ output_text: '{"x":2}' }), { x: 2 });
    assert.deepEqual(parseJsonLoose('prefix {"y":3} suffix'), { y: 3 });
  });
});

describe('createStructuredResponse', () => {
  test('offline flag uses heuristic fallback without network', async () => {
    const result = await createStructuredResponse({
      offline: true,
      model: 'gpt-5.6-luna',
      schemaName: 't',
      schema: { type: 'object', additionalProperties: false, properties: {}, required: [] },
      input: 'x',
      fallback: () => ({ ok: true })
    });
    assert.equal(result.mode, 'fallback');
    assert.equal(result.source, 'heuristic');
    assert.deepEqual(result.data, { ok: true });
  });

  test('injectable responsesCreate receives json_schema structured output body', async () => {
    let captured = null;
    const result = await createStructuredResponse({
      model: 'gpt-5.6-luna',
      schemaName: 'spec_v2_test',
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['value'],
        properties: { value: { type: 'string' } }
      },
      input: 'hello',
      instructions: 'Return JSON',
      responsesCreate: async (body) => {
        captured = body;
        return { output_text: JSON.stringify({ value: 'ok' }) };
      },
      fallback: () => ({ value: 'fallback' })
    });

    assert.equal(result.mode, 'ai');
    assert.equal(result.source, 'openai');
    assert.equal(result.data.value, 'ok');
    assert.ok(captured);
    assert.equal(captured.model, 'gpt-5.6-luna');
    assert.equal(captured.text.format.type, 'json_schema');
    assert.equal(captured.text.format.name, 'spec_v2_test');
    assert.equal(captured.text.format.strict, true);
    assert.ok(captured.text.format.schema);
  });

  test('injectable client.responses.create is used when provided', async () => {
    const client = {
      responses: {
        create: async (body) => {
          assert.equal(body.model, 'gpt-5-mini');
          return { output_text: JSON.stringify({ value: 'from-client' }) };
        }
      }
    };
    const result = await createStructuredResponse({
      client,
      model: 'gpt-5-mini',
      schemaName: 't',
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['value'],
        properties: { value: { type: 'string' } }
      },
      input: 'x',
      fallback: () => ({ value: 'fallback' })
    });
    assert.equal(result.mode, 'ai');
    assert.equal(result.data.value, 'from-client');
  });

  test('failed AI call falls back to heuristic', async () => {
    const result = await createStructuredResponse({
      model: 'gpt-5.6-luna',
      schemaName: 't',
      schema: { type: 'object', additionalProperties: false, properties: {}, required: [] },
      input: 'x',
      maxRetries: 0,
      responsesCreate: async () => {
        throw new Error('boom');
      },
      fallback: () => ({ recovered: true })
    });
    assert.equal(result.mode, 'fallback');
    assert.equal(result.data.recovered, true);
  });

  test('shouldUseOffline is true without key and without injectable client', () => {
    const prev = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    try {
      assert.equal(shouldUseOffline({}), true);
      assert.equal(shouldUseOffline({ offline: true }), true);
      assert.equal(shouldUseOffline({ responsesCreate: async () => ({}) }), false);
    } finally {
      if (prev !== undefined) process.env.OPENAI_API_KEY = prev;
    }
  });
});
