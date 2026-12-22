/**
 * Chat Service
 * Centralized service for managing chat-related operations.
 * Post Assistants sunset: Vector Stores + Conversations + Responses API.
 * HTTP contracts still expose threadId / assistantId (conversation id / vector store id).
 */

const { db, admin } = require('./firebase-admin');
const { logger } = require('./logger');
const { retryWithBackoff, shouldRecreateAssistant, isRetryableError } = require('./retry-handler');
const {
  buildProjectAwareInstructions,
  buildWorkspaceContext,
  parseChatResponseWithActions
} = require('./living-ai-refinement-service');
const { SPEC_CHAT_INSTRUCTIONS } = require('./spec-chat-prompts');

class ChatService {
  constructor(openaiStorage) {
    if (!openaiStorage) {
      throw new Error('OpenAIStorageService is required');
    }
    this.openaiStorage = openaiStorage;
    // In-memory cache for Vector Store IDs (key: specId, value: vs_...)
    this.assistantCache = new Map();
    // In-memory cache for Conversation IDs (key: `${specId}_${userId}`, value: conv_...)
    this.threadCache = new Map();
  }

  /**
   * Resolve the chat resource id stored on a spec (vector store).
   * Prefers openaiVectorStoreId; falls back to openaiAssistantId when it is already vs_*.
   * Legacy asst_* values are treated as missing.
   * @param {object} specData
   * @returns {string|null}
   */
  resolveStoredChatResourceId(specData) {
    if (!specData) return null;
    if (specData.openaiVectorStoreId && this.openaiStorage.isVectorStoreId(specData.openaiVectorStoreId)) {
      return specData.openaiVectorStoreId;
    }
    if (specData.openaiAssistantId && this.openaiStorage.isVectorStoreId(specData.openaiAssistantId)) {
      return specData.openaiAssistantId;
    }
    return null;
  }

  /**
   * Persist chat resource ids (vector store) with dual-write for API compat.
   * @param {string} specId
   * @param {string} vectorStoreId
   */
  async persistChatResourceId(specId, vectorStoreId) {
    await db.collection('specs').doc(specId).update({
      openaiVectorStoreId: vectorStoreId,
      // Compat: frontend/routes still read openaiAssistantId
      openaiAssistantId: vectorStoreId
    });
  }

  /**
   * Verify spec ownership
   * @param {string} specId - Spec ID
   * @param {string} userId - User ID
   * @returns {Promise<object>} Spec document data
   * @throws {Error} If spec not found or user doesn't own it
   */
  async verifySpecOwnership(specId, userId) {
    const specDoc = await db.collection('specs').doc(specId).get();
    if (!specDoc.exists) {
      throw new Error('Spec not found');
    }
    const specData = specDoc.data();
    if (specData.userId !== userId) {
      throw new Error('Unauthorized: User does not own this spec');
    }
    return specData;
  }

  /**
   * Ensure spec is uploaded to OpenAI
   * @param {string} specId - Spec ID
   * @param {object} specData - Spec data
   * @param {string} requestId - Request ID for logging
   * @returns {Promise<string>} File ID
   */
  async ensureSpecUploaded(specId, specData, requestId) {
    const uploadTimestamp = specData.openaiUploadTimestamp?.toMillis ? specData.openaiUploadTimestamp.toMillis() : 0;
    const specUpdatedTimestamp = specData.updatedAt?.toMillis ? specData.updatedAt.toMillis() : 0;
    const needsReupload = specData.openaiFileId && (specUpdatedTimestamp > uploadTimestamp);

    if (!specData.openaiFileId || needsReupload) {
      logger.debug({ requestId, specId, needsReupload }, '[chat-service] Uploading or re-uploading spec to OpenAI');

      if (needsReupload && specData.openaiFileId) {
        try {
          await this.openaiStorage.deleteFile(specData.openaiFileId);
          logger.debug({ requestId, specId, oldFileId: specData.openaiFileId }, '[chat-service] Deleted old OpenAI file');
        } catch (deleteError) {
          logger.warn({ requestId, specId, error: deleteError.message }, '[chat-service] Failed to delete old file, continuing');
        }

        const oldResourceId = this.resolveStoredChatResourceId(specData) || specData.openaiAssistantId;
        if (oldResourceId) {
          try {
            await this.openaiStorage.deleteAssistant(oldResourceId);
            this.assistantCache.delete(specId);
            logger.debug({ requestId, specId, oldResourceId }, '[chat-service] Deleted old chat resource');
          } catch (deleteError) {
            logger.warn({ requestId, specId, error: deleteError.message }, '[chat-service] Failed to delete old chat resource, continuing');
          }

          await db.collection('specs').doc(specId).update({
            openaiAssistantId: admin.firestore.FieldValue.delete(),
            openaiVectorStoreId: admin.firestore.FieldValue.delete()
          });
        }
      }

      const fileId = await retryWithBackoff(
        () => this.openaiStorage.uploadSpec(specId, specData),
        {
          operationName: 'uploadSpec',
          maxRetries: 3,
          initialDelay: 1000
        }
      );

      await db.collection('specs').doc(specId).update({
        openaiFileId: fileId,
        uploadedToOpenAI: true,
        openaiUploadTimestamp: admin.firestore.FieldValue.serverTimestamp()
      });

      logger.info({ requestId, specId, fileId }, '[chat-service] Spec uploaded to OpenAI');
      return fileId;
    }

    return specData.openaiFileId;
  }

  /**
   * Get or create Vector Store chat resource for a spec.
   * @param {string} specId - Spec ID
   * @param {string} fileId - OpenAI File ID
   * @param {string} requestId - Request ID for logging
   * @returns {Promise<string>} Vector store ID (exposed as assistantId in HTTP)
   */
  async getOrCreateAssistant(specId, fileId, requestId) {
    if (this.assistantCache.has(specId)) {
      const cachedId = this.assistantCache.get(specId);
      logger.debug({ requestId, specId, assistantId: cachedId }, '[chat-service] Using cached chat resource ID');

      try {
        const resource = await this.openaiStorage.getAssistant(cachedId);
        const hasVectorStore = resource.tool_resources?.file_search?.vector_store_ids?.length > 0;
        if (hasVectorStore) {
          return cachedId;
        }
        logger.warn({ requestId, specId, assistantId: cachedId }, '[chat-service] Cached chat resource missing vector store, recreating');
      } catch (error) {
        logger.warn({ requestId, specId, assistantId: cachedId, error: error.message }, '[chat-service] Cached chat resource not found, recreating');
        this.assistantCache.delete(specId);
      }
    }

    const specDoc = await db.collection('specs').doc(specId).get();
    const specData = specDoc.data();
    let assistantId = this.resolveStoredChatResourceId(specData);

    if (assistantId) {
      try {
        const verified = await this.openaiStorage.ensureAssistantHasVectorStore(assistantId, fileId);
        const hasVectorStore = verified.tool_resources?.file_search?.vector_store_ids?.length > 0;

        if (hasVectorStore) {
          this.assistantCache.set(specId, assistantId);
          logger.debug({ requestId, specId, assistantId }, '[chat-service] Using existing vector store chat resource');
          return assistantId;
        }

        logger.warn({ requestId, specId, assistantId }, '[chat-service] Chat resource missing vector store, recreating');
      } catch (error) {
        logger.warn({ requestId, specId, assistantId, error: error.message }, '[chat-service] Failed to ensure vector store, recreating');
      }

      try {
        await this.openaiStorage.deleteAssistant(assistantId);
      } catch (deleteError) {
        logger.warn({ requestId, specId, assistantId, error: deleteError.message }, '[chat-service] Failed to delete old chat resource, continuing');
      }
    } else if (specData?.openaiAssistantId && this.openaiStorage.isLegacyAssistantId(specData.openaiAssistantId)) {
      logger.warn(
        { requestId, specId, legacyAssistantId: specData.openaiAssistantId },
        '[chat-service] Dropping legacy asst_* id after Assistants sunset'
      );
      try {
        await this.openaiStorage.deleteAssistant(specData.openaiAssistantId);
      } catch (_) {
        /* ignore */
      }
    }

    logger.info({ requestId, specId }, '[chat-service] Creating new vector store chat resource');
    const assistant = await retryWithBackoff(
      () => this.openaiStorage.createAssistant(specId, fileId),
      {
        operationName: 'createAssistant',
        maxRetries: 3,
        initialDelay: 2000
      }
    );

    assistantId = assistant.id;
    await this.persistChatResourceId(specId, assistantId);
    this.assistantCache.set(specId, assistantId);

    logger.info({ requestId, specId, assistantId }, '[chat-service] Chat resource created and cached');
    return assistantId;
  }

  /**
   * Ensure spec is ready for chat (uploaded + vector store ready)
   * @param {string} specId
   * @param {string} userId
   * @param {string} requestId
   * @returns {Promise<{fileId: string, assistantId: string}>}
   */
  async ensureSpecReadyForChat(specId, userId, requestId) {
    const specData = await this.verifySpecOwnership(specId, userId);
    const fileId = await this.ensureSpecUploaded(specId, specData, requestId);
    const assistantId = await this.getOrCreateAssistant(specId, fileId, requestId);
    return { fileId, assistantId };
  }

  /**
   * Handle chat resource error and recreate if needed
   * @returns {Promise<string|null>} New Vector Store ID if recreated, null otherwise
   */
  async handleAssistantError(error, specId, userId, fileId, requestId) {
    if (!shouldRecreateAssistant(error)) {
      return null;
    }

    logger.warn({ requestId, specId, error: error.message }, '[chat-service] Chat resource error detected, recreating');

    try {
      await this.verifySpecOwnership(specId, userId);

      const specDoc = await db.collection('specs').doc(specId).get();
      const specData = specDoc.data();
      const oldId = this.resolveStoredChatResourceId(specData) || specData?.openaiAssistantId;

      if (oldId) {
        try {
          await this.openaiStorage.deleteAssistant(oldId);
          this.assistantCache.delete(specId);
          await new Promise(resolve => setTimeout(resolve, 1000));
        } catch (deleteError) {
          logger.warn({ requestId, specId, error: deleteError.message }, '[chat-service] Failed to delete old chat resource, continuing');
        }
      }

      const newAssistant = await retryWithBackoff(
        () => this.openaiStorage.createAssistant(specId, fileId),
        {
          operationName: 'recreateAssistant',
          maxRetries: 3,
          initialDelay: 2000
        }
      );

      const newAssistantId = newAssistant.id;
      await this.openaiStorage.ensureAssistantHasVectorStore(newAssistantId, fileId);
      await new Promise(resolve => setTimeout(resolve, 1000));
      await this.persistChatResourceId(specId, newAssistantId);
      this.assistantCache.set(specId, newAssistantId);

      logger.info({ requestId, specId, newAssistantId }, '[chat-service] Chat resource recreated successfully');
      return newAssistantId;
    } catch (recreateError) {
      logger.error({ requestId, specId, error: recreateError.message }, '[chat-service] Failed to recreate chat resource');
      throw new Error(`Failed to recreate chat resource: ${recreateError.message}`);
    }
  }

  /**
   * Create a Conversation for chat (HTTP: threadId)
   */
  async createThread(specId, userId, requestId) {
    const cacheKey = `${specId}_${userId}`;

    if (this.threadCache.has(cacheKey)) {
      logger.debug({ requestId, specId, userId, threadId: this.threadCache.get(cacheKey) }, '[chat-service] Using cached conversation ID');
      return this.threadCache.get(cacheKey);
    }

    const thread = await retryWithBackoff(
      () => this.openaiStorage.createThread(),
      {
        operationName: 'createThread',
        maxRetries: 2,
        initialDelay: 500
      }
    );

    const threadId = thread.id;
    this.threadCache.set(cacheKey, threadId);

    logger.debug({ requestId, specId, userId, threadId }, '[chat-service] Conversation created and cached');
    return threadId;
  }

  /**
   * Get or create Brain Dump conversation for a spec
   */
  async getOrCreateBrainDumpThread(specId, userId, requestId) {
    const specData = await this.verifySpecOwnership(specId, userId);
    const { fileId, assistantId } = await this.ensureSpecReadyForChat(specId, userId, requestId);

    const specDoc = await db.collection('specs').doc(specId).get();
    const currentData = specDoc.data();
    let threadId = currentData?.brainDumpThreadId;

    // Legacy Assistants thread_* ids are unusable after sunset — remint Conversation.
    if (threadId && String(threadId).startsWith('thread_')) {
      logger.warn({ requestId, specId, threadId }, '[chat-service] Replacing legacy Brain Dump thread_* with Conversation');
      threadId = null;
    }

    if (threadId) {
      logger.debug({ requestId, specId, threadId }, '[chat-service] Using existing Brain Dump conversation');
      return { threadId, assistantId };
    }

    const thread = await retryWithBackoff(
      () => this.openaiStorage.createThread(),
      {
        operationName: 'createThread',
        maxRetries: 2,
        initialDelay: 500
      }
    );

    threadId = thread.id;
    await db.collection('specs').doc(specId).update({
      brainDumpThreadId: threadId
    });

    logger.info({ requestId, specId, threadId }, '[chat-service] Brain Dump conversation created and saved');
    return { threadId, assistantId };
  }

  clearCache(specId) {
    this.assistantCache.delete(specId);
    for (const key of this.threadCache.keys()) {
      if (key.startsWith(`${specId}_`)) {
        this.threadCache.delete(key);
      }
    }
    logger.debug({ specId }, '[chat-service] Cache cleared for spec');
  }

  clearAllCaches() {
    this.assistantCache.clear();
    this.threadCache.clear();
    logger.debug('[chat-service] All caches cleared');
  }

  /**
   * Build project-aware Responses instructions (stable base + live workspace context).
   * Keeps file_search base instructions intact and appends structured workspace state
   * so prompt-prefix caching remains stable across turns when the workspace is unchanged.
   * @param {object} specData
   * @returns {string}
   */
  buildProjectAwareInstructions(specData) {
    return buildProjectAwareInstructions(specData, SPEC_CHAT_INSTRUCTIONS);
  }

  /**
   * @param {object} specData
   * @returns {string}
   */
  buildWorkspaceContext(specData) {
    return buildWorkspaceContext(specData);
  }

  /**
   * Parse model output into reply + optional suggestedActions (backwards-compatible).
   * @param {string|object} response
   * @returns {{ reply: string, suggestedActions: Array<object> }}
   */
  parseChatResponseWithActions(response) {
    return parseChatResponseWithActions(response);
  }
}

module.exports = ChatService;
