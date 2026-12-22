const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const OpenAIStorageService = require('./openai-storage-service');

describe('OpenAIStorageService Responses migration', () => {
  let service;
  let fetches;

  beforeEach(() => {
    fetches = [];
    service = new OpenAIStorageService('test-key');
    service._fetch = async (url, options = {}) => {
      fetches.push({ url, options });
      const body = options.body ? JSON.parse(options.body) : null;

      if (url.endsWith('/conversations') && options.method === 'POST') {
        return jsonResponse({ id: 'conv_test123', object: 'conversation' });
      }
      if (url.includes('/vector_stores/') && options.method === 'GET') {
        return jsonResponse({ id: 'vs_abc', status: 'completed', name: 'Spec VS' });
      }
      if (url.endsWith('/vector_stores') && options.method === 'POST') {
        return jsonResponse({ id: 'vs_new1', status: 'completed', name: body?.name || 'VS' });
      }
      if (url.endsWith('/responses') && options.method === 'POST') {
        return jsonResponse({
          id: 'resp_1',
          output_text: 'Based on the specification, the app is RelayDesk.',
          output: [
            {
              type: 'message',
              content: [{ type: 'output_text', text: 'Based on the specification, the app is RelayDesk.' }]
            }
          ],
          usage: { input_tokens: 100, output_tokens: 20 }
        });
      }
      return jsonResponse({ error: 'unexpected' }, 500);
    };
  });

  test('createThread creates a Conversation (not Assistants thread)', async () => {
    const thread = await service.createThread();
    assert.equal(thread.id, 'conv_test123');
    assert.ok(fetches.some((f) => f.url.endsWith('/conversations')));
    assert.ok(!fetches.some((f) => f.url.includes('/threads')));
  });

  test('createSpecVectorStore returns vs_* chat resource without Assistants API', async () => {
    service.waitForVectorStoreReady = async () => true;
    const resource = await service.createSpecVectorStore('spec1', 'file_1');
    assert.equal(resource.id, 'vs_new1');
    assert.deepEqual(resource.tool_resources.file_search.vector_store_ids, ['vs_new1']);
    assert.ok(fetches.every((f) => !f.url.includes('/assistants')));
  });

  test('sendMessage uses Responses API with file_search + conversation', async () => {
    service.verifyAssistantReady = async () => ({ ready: true, assistant: service.toChatResource('vs_abc') });
    const text = await service.sendMessage('conv_existing', 'vs_abc', 'What is the app name?');
    assert.equal(text, 'Based on the specification, the app is RelayDesk.');

    const responsesCall = fetches.find((f) => f.url.endsWith('/responses'));
    assert.ok(responsesCall);
    const body = JSON.parse(responsesCall.options.body);
    assert.equal(body.conversation, 'conv_existing');
    assert.equal(body.tools[0].type, 'file_search');
    assert.deepEqual(body.tools[0].vector_store_ids, ['vs_abc']);
    assert.ok(body.instructions);
    assert.ok(!responsesCall.options.headers['OpenAI-Beta']);
  });

  test('sendMessage remints Conversation when given legacy thread_* id', async () => {
    service.verifyAssistantReady = async () => ({ ready: true, assistant: service.toChatResource('vs_abc') });
    const result = await service.sendMessage('thread_legacy', 'vs_abc', 'Hello');
    assert.equal(typeof result, 'object');
    assert.equal(result.threadId, 'conv_test123');
    assert.equal(result.response, 'Based on the specification, the app is RelayDesk.');
  });

  test('getAssistant rejects legacy asst_* ids', async () => {
    await assert.rejects(
      () => service.getAssistant('asst_old'),
      /Legacy Assistants API/
    );
  });

  test('extractResponseText reads output_text and message blocks', () => {
    assert.equal(service.extractResponseText({ output_text: 'hi' }), 'hi');
    assert.equal(
      service.extractResponseText({
        output: [{ type: 'message', content: [{ type: 'output_text', text: 'block' }] }]
      }),
      'block'
    );
  });

  test('isVectorStoreId / isLegacyAssistantId helpers', () => {
    assert.equal(service.isVectorStoreId('vs_1'), true);
    assert.equal(service.isLegacyAssistantId('asst_1'), true);
    assert.equal(service.isConversationId('conv_1'), true);
    assert.equal(service.isConversationId('thread_1'), true);
  });

  test('createJsonResponse posts to Responses API with json_schema (not Assistants)', async () => {
    service._fetch = async (url, options = {}) => {
      fetches.push({ url, options });
      if (url.endsWith('/responses') && options.method === 'POST') {
        return jsonResponse({
          id: 'resp_json',
          output_text: JSON.stringify({ summary: 'ok', proposedContent: 'x' })
        });
      }
      return jsonResponse({ error: 'unexpected' }, 500);
    };
    const parsed = await service.createJsonResponse({
      instructions: 'Return JSON',
      input: 'hello',
      schemaName: 'impact_preview',
      schema: {
        type: 'object',
        properties: { summary: { type: 'string' } },
        required: ['summary'],
        additionalProperties: true
      },
      model: 'gpt-5-mini'
    });
    assert.equal(parsed.summary, 'ok');
    assert.equal(parsed.proposedContent, 'x');
    const responsesCall = fetches.find((f) => f.url.endsWith('/responses'));
    assert.ok(responsesCall);
    const body = JSON.parse(responsesCall.options.body);
    assert.equal(body.model, 'gpt-5-mini');
    assert.equal(body.text.format.type, 'json_schema');
    assert.equal(body.text.format.name, 'impact_preview');
    assert.ok(!fetches.some((f) => f.url.includes('/assistants')));
  });

  test('sendMessage accepts instructions override for project-aware chat', async () => {
    service.verifyAssistantReady = async () => ({ ready: true, assistant: service.toChatResource('vs_abc') });
    await service.sendMessage('conv_existing', 'vs_abc', 'Hi', {
      instructions: 'CUSTOM_PROJECT_INSTRUCTIONS'
    });
    const responsesCall = fetches.find((f) => f.url.endsWith('/responses'));
    const body = JSON.parse(responsesCall.options.body);
    assert.equal(body.instructions, 'CUSTOM_PROJECT_INSTRUCTIONS');
  });
});

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    async json() {
      return payload;
    },
    async text() {
      return JSON.stringify(payload);
    }
  };
}
