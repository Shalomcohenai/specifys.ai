const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

/**
 * Unit-test resolve helpers without loading firebase-admin.
 * Mirrors ChatService.resolveStoredChatResourceId logic with the same predicates.
 */
function resolveStoredChatResourceId(specData, openaiStorage) {
  if (!specData) return null;
  if (specData.openaiVectorStoreId && openaiStorage.isVectorStoreId(specData.openaiVectorStoreId)) {
    return specData.openaiVectorStoreId;
  }
  if (specData.openaiAssistantId && openaiStorage.isVectorStoreId(specData.openaiAssistantId)) {
    return specData.openaiAssistantId;
  }
  return null;
}

describe('ChatService Responses migration helpers', () => {
  const openaiStorage = {
    isVectorStoreId: (id) => typeof id === 'string' && id.startsWith('vs_'),
    isLegacyAssistantId: (id) => typeof id === 'string' && id.startsWith('asst_')
  };

  test('prefers openaiVectorStoreId over legacy asst_*', () => {
    assert.equal(
      resolveStoredChatResourceId(
        { openaiVectorStoreId: 'vs_1', openaiAssistantId: 'asst_old' },
        openaiStorage
      ),
      'vs_1'
    );
  });

  test('accepts openaiAssistantId when it already holds a vs_* id (compat dual-write)', () => {
    assert.equal(
      resolveStoredChatResourceId({ openaiAssistantId: 'vs_compat' }, openaiStorage),
      'vs_compat'
    );
  });

  test('treats legacy asst_* as missing so callers recreate', () => {
    assert.equal(
      resolveStoredChatResourceId({ openaiAssistantId: 'asst_legacy' }, openaiStorage),
      null
    );
  });
});

// Also load real ChatService helpers via OpenAIStorageService predicates (no Firebase).
const OpenAIStorageService = require('./openai-storage-service');

describe('OpenAIStorageService id predicates used by ChatService', () => {
  const s = new OpenAIStorageService('k');

  test('vector store / legacy assistant / conversation id detection', () => {
    assert.equal(s.isVectorStoreId('vs_x'), true);
    assert.equal(s.isLegacyAssistantId('asst_x'), true);
    assert.equal(s.isConversationId('conv_x'), true);
    assert.equal(s.isConversationId('thread_old'), true);
    assert.equal(s.isVectorStoreId('asst_x'), false);
  });
});
